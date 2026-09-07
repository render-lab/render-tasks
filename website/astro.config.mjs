import starlight from "@astrojs/starlight";
import icon from "astro-icon";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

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
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/render-lab/render-tasks",
        },
      ],
      sidebar: [
        { label: "Quickstart", slug: "quickstart" },
        { label: "Python", slug: "python" },
        { label: "Tasks", link: "/tasks/" },
        { label: "Examples", link: "/examples/" },
        { label: "Principles", link: "/principles/" },
        { label: "Decisions", link: "/decisions/" },
        { label: "Contributing", link: "/contributing/" },
        { label: "Status", link: "/status/" },
      ],
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
