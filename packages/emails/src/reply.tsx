import React from "react";
import { Html, Body, Text, render } from "react-email";

// Customer replies retain the exact plain-text body and use the tenant's channel.
export function renderReply(body: string) {
  return render(
    <Html>
      <Body>
        <Text style={{ whiteSpace: "pre-wrap" }}>{body}</Text>
      </Body>
    </Html>,
  );
}
