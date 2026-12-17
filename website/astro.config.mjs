import starlight from "@astrojs/starlight";
import icon from "astro-icon";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { repositories } from "./src/lib/repositories.ts";

export default defineConfig({
  integrations: [
    icon(),
    starlight({
      title: "Render Tasks",
      description:
        "Namespaced, versioned durable tasks for Render Workflows.",
      favicon: "/favicon.png",
      customCss: ["./src/styles/global.css"],
      expressiveCode: {
        themes: ["github-dark"],
        plugins: [{
          name: "Keyboard-accessible code blocks",
          hooks: {
            postprocessRenderedBlock({ renderData }) {
              function visit(node) {
                if (node.type === "element" && node.tagName === "pre") {
                  node.properties.tabIndex = 0;
                }
                for (const child of node.children ?? []) visit(child);
              }
              visit(renderData.blockAst);
            },
          },
        }],
        styleOverrides: {
          borderRadius: "0px",
          borderColor: "var(--sl-color-hairline-light)",
        },
      },
      components: {
        Footer: "./src/components/SiteFooter.astro",
        MarkdownContent: "./src/components/ProseContent.astro",
        Sidebar: "./src/components/CollapsibleSidebar.astro",
      },
      sidebar: [
        {
          label: "Getting started",
          items: [
            { label: "TypeScript", slug: "quickstart" },
            { label: "Python", slug: "python" },
          ],
        },
        { label: "Task packs", link: "/tasks/" },
        { label: "Examples", link: "/examples/" },
        { label: "Principles", link: "/principles/" },
        { label: "Design choices", link: "/decisions/" },
        { label: "Custom tasks", link: "/contributing/" },
        { label: "Verification", link: "/status/" },
        {
          label: "GitHub",
          items: Object.entries(repositories).map(([language, link]) => ({
            label: `${language} repository`,
            link,
          })),
        },
      ],
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
