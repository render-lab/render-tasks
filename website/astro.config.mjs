import starlight from "@astrojs/starlight";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [
    starlight({
      title: "Render Tasks",
      description:
        "Namespaced, versioned durable tasks for Render Workflows.",
      customCss: ["./src/styles/global.css"],
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/render-lab/render-tasks",
        },
      ],
      sidebar: [
        { label: "Quickstart", slug: "quickstart" },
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
