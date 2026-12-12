import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({plugins:[react()],publicDir:false,build:{outDir:"dist",lib:{entry:"src/index.ts",formats:["es"],fileName:"orinadus-dither",cssFileName:"style"},rolldownOptions:{external:["react","react/jsx-runtime"],output:{banner:'"use client";'}}}});
