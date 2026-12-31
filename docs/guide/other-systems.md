# Other systems

This app is what people see. Behind it, other systems can do part of the work: programs of your own,
or tools of others. This guide says how they talk to each other.

```text
                 ── quick question ──►   waits for the answer
   this app      ── long work ───────►   a system of your own
                 ◄─ how far it is ────
                 ◄─ news ─────────────   or a tool of others
```

## Which way to use

| You want | Use | Why |
| --- | --- | --- |
| An answer within a few seconds: a calculation, a check | A call with `callSystem` | Simple, and the person sees the answer at once |
| Work of minutes or hours: a report, an import, a model | A [background task](./background-tasks.md) | Nobody has to wait, and the bell tells when it is done |
| To hear about something: an order, stock that runs out, a script that ran at night | A message to `/api/webhooks/…` | The app does not have to keep asking |

All three are plain HTTP with JSON (a REST API). Everything can speak it, you can try it with
`curl`, and it works on every host.

### Is there nothing faster?

The network is almost never what is slow; the work itself is. These are worth it only when you
measured that you need them:

| Instead | Worth it when | What it costs |
| --- | --- | --- |
| A queue (Vercel Queues, SQS, RabbitMQ) | Hundreds of jobs a minute, or work that must wait while the other system is off | One more thing to run and watch |
| gRPC | Thousands of small calls a second between your own servers | Harder to try and to read, does not fit well on Vercel |
| One database for both | Never for writing | The other system goes around the rules for tenants and roles, and a change of a table breaks both |
| A file in storage | More than a few MB | Nothing much: put it in [file storage](./getting-started.md#settings) and send its key |

Moving to a queue later changes how a job gets to the other system. The background task, the screen and the
bell stay the same.

## A system of your own

Any language will do: it is HTTP with JSON. Both sides sign with one secret, as
[Standard Webhooks](https://www.standardwebhooks.com) describes.

1. Make the secret with `echo "whsec_$(openssl rand -base64 32)"`. Both sides get the same one.
2. Put its address and the secret in `src/config/env.ts` and `.env.example`, and describe it in `src/config/systems.ts`:

   ```ts
   export const warehouse = readOwnSystem("Warehouse", "WAREHOUSE", env.WAREHOUSE_URL, env.WAREHOUSE_SECRET);
   ```

3. Ask it something, in a service of the app:

   ```ts
   const { days } = await callSystem(warehouse, "/delivery-days", {
     answer: z.object({ days: z.number() }),
     body: { country, kilos },
   });
   ```

4. Does it send messages? Add it to `src/config/webhooks.ts`. It sends them to `/api/webhooks/warehouse`:

   ```ts
   ...(warehouse && { warehouse: { read: readOwnMessage(warehouse.secret), events: {} } }),
   ```

When it does not answer, people read "Warehouse does not answer now. Try again later." and you
find the reason under **Errors**. Work that takes long is a [background task](./background-tasks.md).

**A new secret, without a stop:** put both in the setting with a space between them, the new one first.
Do that on both sides, and then take the old one out.

## Hear something from it

Say what the app does with the message, next to your feature:

```ts
export const orderShipped = defineEvent({
  data: z.object({ tenantId: z.string(), orderId: z.string() }),
  handle: async ({ tenantId, orderId }, tx) => {
    // Both, so an order of another tenant is never touched.
    await tx.order.updateMany({ where: { id: orderId, tenantId }, data: { status: "shipped" } });
    return () => notifyManagers(tenantId, "", { title: "An order was shipped", href: "/dashboard/orders" });
  },
});
```

Give it a name in the `events` of its sender in `src/config/webhooks.ts`: `"order.shipped": orderShipped`. What is saved with `tx` and the
note "this message was handled" go together, so it happens once. What you return runs after that.

## Let it read from the app

Usually you do not need this: send along what it needs. If it really has to ask, make a route
for that one question, which checks the same signature:

```ts
export const POST = withRateLimit(async (request: NextRequest) => {
  const body = await request.text();
  if (!warehouse || !readSignedId(warehouse.secret, request.headers, body)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { tenantId } = z.object({ tenantId: z.string() }).parse(JSON.parse(body));
  return NextResponse.json({ data: await listOpenOrders(tenantId) });
});
```

## A tool of others

The same three ways. Only who proves what is different.

| | Your own system | A tool of others |
| --- | --- | --- |
| The app calls it with | A signature, by `secret` | Its API key, by `headers` |
| It proves itself with | The same signature | Its own signature; every tool does it differently |
| When it changes | You change both sides | It changes without asking. Read only the fields you use |
| When it is down | You fix it | You wait. Let the rest of your app go on working |
| It may know | What the work needs | Less: check what your customers agreed to |

1. Put its key in `src/config/env.ts` and `.env.example`, and describe it in `src/config/systems.ts`:

   ```ts
   export const github: System | null = env.GITHUB_TOKEN
     ? { name: "GitHub", url: "https://api.github.com", headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}` } }
     : null;
   ```

2. Write one service around it, with functions in your own words. When you change to another tool,
   only that file changes.

3. Does it send messages? Add it to `src/config/webhooks.ts`, with its own way to sign:

   ```ts
   github: {
     read: (headers, body) => {
       const expected = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
       if (!isSameSecret(headers.get("x-hub-signature-256") ?? "", expected)) return null;
       return { id: headers.get("x-github-delivery")!, type: headers.get("x-github-event")!, data: JSON.parse(body) };
     },
     events: { issues: issueChanged },
   },
   ```

   Then give the tool the address `https://your-app.com/api/webhooks/github`.

## Problems

| You see | Try |
| --- | --- |
| "Warehouse does not answer now" | Is it running, and is its address right? The reason is under **Errors** |
| It answers 401 | The secret differs, or a clock is more than five minutes wrong |
| Long work stays at 0% | It cannot reach `APP_URL`. Look in its log |
| News does not arrive | The type is not in `src/config/webhooks.ts`, or it answered 400: see **Errors** |

## The API document

`/api/openapi.json` describes the routes that other systems may call, in OpenAPI 3.1. Add a route to the
list in `src/config/api-docs.ts` when someone starts calling it. Import it into Postman, Insomnia or a code generator.
