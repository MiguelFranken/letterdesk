import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { Tool } from "@modelcontextprotocol/client";

import { publicUrl, remoteFetch } from "./network";

export type Call = {
  name: string;
  args: Record<string, unknown>;
  approved: boolean;
};

export async function readServer(
  url: string,
  bearer: string,
  call?: Call,
  reviewedRead = false,
  chatOnly = false,
) {
  const client = new Client({ name: "Letterdesk", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(publicUrl(url), {
    fetch: remoteFetch,
    requestInit: { headers: { Authorization: "Bearer " + bearer } },
  });

  try {
    await client.connect(transport, { timeout: 10_000 });
    const tools: Array<Tool> = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await client.listTools({ cursor }, { timeout: 10_000 });
      for (const tool of result.tools) {
        if (
          tools.length >= 500 ||
          !/^[a-zA-Z0-9._-]{1,128}$/.test(tool.name) ||
          tools.some((t) => t.name === tool.name) ||
          JSON.stringify(tool.inputSchema).length > 32_000
        ) {
          continue;
        }

        tools.push({
          name: tool.name,
          description: tool.description?.slice(0, 600),
          inputSchema: tool.inputSchema,
          annotations: {
            readOnlyHint:
              tool.annotations?.destructiveHint === true
                ? false
                : tool.annotations?.readOnlyHint,
          },
        });
      }

      cursor = result.nextCursor;
      if (!cursor) {
        break;
      }
    }

    function check(value: unknown) {
      const text = JSON.stringify(value);
      if (text.length > 1_000_000 || text.includes(bearer)) {
        throw Error("Unsafe response");
      }
    }

    check(tools);
    if (!call) {
      return { tools };
    }

    const tool = tools.find((t) => t.name === call.name);
    // An explicit write or destructive hint always overrides a local read classification.
    const readOnly = tool?.annotations?.readOnlyHint ?? reviewedRead;
    if (!tool || (!chatOnly && !call.approved && !readOnly)) {
      throw Error("Approval required");
    }

    const result = await client.callTool(
      { name: call.name, arguments: call.args },
      { timeout: 15_000 },
    );

    if (result.isError) {
      throw Error("Tool failed");
    }

    const output = result.structuredContent ?? result.content;
    check(output);

    return { tools, output: JSON.stringify(output).slice(0, 24_000) };
  } finally {
    await client.close().catch(() => undefined);
  }
}
