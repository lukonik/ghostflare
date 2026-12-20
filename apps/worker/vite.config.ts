import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  css: {
    postcss: {
      plugins: [
        {
          postcssPlugin: "koenig-rem-scale",
          Once(root) {
            const file = root.source?.input.file?.replaceAll("\\", "/");
            if (!file?.endsWith("/@tryghost/koenig-lexical/dist/style.css")) return;

            // Ghost Admin sets a 62.5% root size. Convert the packaged styles
            // to the same scale while keeping Ghostflare's root size for the shell.
            const lengths =
              /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?<![\w.-])(-?(?:\d*\.)?\d+)rem\b/g;
            root.walkDecls((declaration) => {
              declaration.value = declaration.value.replace(lengths, (value, amount) =>
                amount === undefined ? value : `${Number(amount) * 0.625}rem`,
              );
            });
          },
        },
      ],
    },
  },
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart(),
    react(),
    tailwindcss(),
  ],
});
