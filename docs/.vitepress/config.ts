import { defineConfig } from "vitepress";

const base = process.env.DOCS_BASE_PATH ?? "/";

export default defineConfig({
  base,
  lang: "en-US",
  title: "Shift",
  description:
    "Durable, typed jobs for React Native: stored before they are acknowledged, run only when the host allows it.",
  cleanUrls: true,
  themeConfig: {
    nav: [
      { text: "Guide", link: "/getting-started" },
      { text: "API", link: "/api" },
      { text: "Errors", link: "/errors" },
      { text: "Expo", link: "/expo" },
      { text: "GitHub", link: "https://github.com/priemskiyyy/shift" },
    ],
    sidebar: [
      {
        text: "Start here",
        items: [
          { text: "What Shift is", link: "/" },
          { text: "Getting started", link: "/getting-started" },
        ],
      },
      {
        text: "Guides",
        items: [
          { text: "Tasks", link: "/tasks" },
          { text: "Recipes", link: "/recipes" },
          { text: "Lifecycle and observation", link: "/lifecycle" },
          { text: "Ownership", link: "/ownership" },
          { text: "Storage and recovery", link: "/storage" },
          { text: "Expo setup", link: "/expo" },
          { text: "React", link: "/react" },
          { text: "Devtools", link: "/devtools" },
        ],
      },
      {
        text: "Reference",
        items: [
          { text: "API reference", link: "/api" },
          { text: "Errors", link: "/errors" },
          { text: "Troubleshooting", link: "/troubleshooting" },
          { text: "Testing", link: "/testing" },
          { text: "Writing an adapter", link: "/writing-an-adapter" },
          { text: "Verification", link: "/verification" },
          { text: "Architecture", link: "/internals/architecture" },
        ],
      },
    ],
    search: { provider: "local" },
    outline: { level: [2, 3] },
    socialLinks: [
      { icon: "github", link: "https://github.com/priemskiyyy/shift" },
    ],
    footer: { message: "Released under the MIT License." },
  },
});
