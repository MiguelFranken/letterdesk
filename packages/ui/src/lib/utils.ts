import { createCn } from "cn/config";

// Keep semantic typography independent of text colors and font families.
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "caption",
            "meta",
            "ui",
            "copy",
            "reading",
            "subject",
            "subtitle",
            "section",
            "title",
            "page",
            "display",
            "hero",
          ],
        },
      ],
      "font-weight": [{ font: ["heading"] }],
      shadow: [{ shadow: ["popover", "dialog"] }],
    },
  },
});
