import "server-only";

import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getStorageSettings } from "./settings";

/** Made for each call: a super admin can change the settings while the app runs. */
async function connect() {
  const settings = await getStorageSettings();
  if (!settings) throw new Error("File storage is not set up. Do that in Site settings, or with R2_* in the environment.");
  const { accountId, accessKeyId, secretAccessKey, bucket } = settings;
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
  return { client, bucket };
}

/**
 * Upload a file to R2. Returns the key on success.
 * Requires file storage to be set up.
 */
export async function putObject(
  key: string,
  body: Buffer | Uint8Array | string,
  contentType?: string
): Promise<string> {
  const { client, bucket } = await connect();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );
  return key;
}

/**
 * Delete a file from R2.
 */
export async function deleteObject(key: string): Promise<void> {
  const { client, bucket } = await connect();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
}

/** For files that everyone may see, always. Needs the public address of the bucket in the settings. */
export async function getPublicUrl(key: string): Promise<string> {
  const publicUrl = (await getStorageSettings())?.publicUrl;
  if (!publicUrl) throw new Error("The public address of the file storage is not set");
  return `${publicUrl.replace(/\/$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** A link for reading a private file. Expires in 1 hour by default. */
export async function getSignedUrlForKey(
  key: string,
  expiresIn = 3600
): Promise<string> {
  const { client, bucket } = await connect();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
  });
  return getSignedUrl(client, command, { expiresIn });
}
