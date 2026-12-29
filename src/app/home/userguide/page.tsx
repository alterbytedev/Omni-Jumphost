import React from "react";
import { readFile } from "fs/promises";
import { join } from "path";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import { Container } from "@/components/home/Section";
import { Header } from "@/components/home/Header";
import { Footer } from "@/components/home/Footer";
import { DocContent } from "@/components/home/DocContent";
import { getAppName } from "@/lib/server/settings";
import { isSignupEnabled } from "@/lib/server/site-config";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Developer guide", description: `Developer guide for ${await getAppName()}` };
}

export const dynamic = "force-dynamic";

async function getDocContent(): Promise<string> {
  const filePath = join(process.cwd(), "docs/guide/developer-guide.md");
  const content = await readFile(filePath, "utf-8");
  return content;
}

export default async function DocumentationPage() {
  const [content, signupEnabled, appName] = await Promise.all([
    getDocContent(),
    isSignupEnabled(),
    getAppName(),
  ]);

  return (
    <div className="min-h-screen">
      <Header signupEnabled={signupEnabled} />
      <main>
        <Container className="max-w-4xl py-8 md:py-12">
          <ButtonLink href="/home" variant="ghost" className="mb-6 -ml-2.5">
            <ArrowLeft />
            Back to home
          </ButtonLink>
          <DocContent content={content} />
        </Container>
      </main>
      <Footer signupEnabled={signupEnabled} appName={appName} />
    </div>
  );
}
