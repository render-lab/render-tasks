import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { templateImpl } from "../src/template.js";

describe("templateImpl", () => {
  it("substitutes {{var}} into subject, text, and html", async () => {
    const res = await templateImpl(fakeCtx(), {
      subject: "Welcome {{name}}",
      body: "Hi {{name}},\nYour code is {{code}}.",
      data: { name: "Ada", code: 42 },
    });

    expect(res.subject).toBe("Welcome Ada");
    expect(res.text).toBe("Hi Ada,\nYour code is 42.");
    expect(res.html).toBe("<p>Hi Ada,</p>\n<p>Your code is 42.</p>");
  });

  it("escapes HTML-unsafe characters in the html render", async () => {
    const res = await templateImpl(fakeCtx(), {
      subject: "s",
      body: "5 < 6 & <b>bold</b>",
    });

    expect(res.text).toBe("5 < 6 & <b>bold</b>");
    expect(res.html).toBe(
      "<p>5 &lt; 6 &amp; &lt;b&gt;bold&lt;/b&gt;</p>",
    );
  });

  it("leaves unknown placeholders intact and drops blank lines from html", async () => {
    const res = await templateImpl(fakeCtx(), {
      subject: "Hi {{missing}}",
      body: "line one\n\nline two",
    });

    expect(res.subject).toBe("Hi {{missing}}");
    expect(res.html).toBe("<p>line one</p>\n<p>line two</p>");
  });
});
