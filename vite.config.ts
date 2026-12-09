import { defineConfig, type Plugin } from "vite";

const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
};

function coiPlugin(): Plugin {
  return {
    name: "coi-serviceworker",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (ctx.server) return html;
        return html.replace(
          "<head>",
          '<head>\n    <script src="./coi-serviceworker.js"></script>',
        );
      },
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [coiPlugin()],
  server: { headers: isolationHeaders },
  preview: { headers: isolationHeaders },
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
  },
});
