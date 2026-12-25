import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const host = process.env.TAURI_DEV_HOST;
const normalizePath = (value: string) => value.replace(/\\/g, '/');
const hasNodeModulePackage = (id: string, pkg: string) => {
    const normalized = normalizePath(id);
    return (
        normalized.includes(`/node_modules/${pkg}/`) || normalized.endsWith(`/node_modules/${pkg}`)
    );
};

// https://vite.dev/config/
export default defineConfig({
    plugins: [react()],

    // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
    //
    // 1. prevent Vite from obscuring rust errors
    clearScreen: false,
    // 2. tauri expects a fixed port, fail if that port is not available
    server: {
        port: 1420,
        strictPort: true,
        host: host || false,
        hmr: host
            ? {
                  protocol: 'ws',
                  host,
                  port: 1421,
              }
            : undefined,
        watch: {
            // 3. tell Vite to ignore watching `src-tauri`
            ignored: ['**/src-tauri/**'],
        },
    },

    // Keep the context engine's data files and locally patched noVNC out of the prebundle cache.
    optimizeDeps: {
        exclude: ['@enjoys/context-engine', '@novnc/novnc'],
    },

    build: {
        rollupOptions: {
            output: {
                // Leave shared build helpers out of deferred manual chunks.
                onlyExplicitManualChunks: true,
                // Keep large editor/runtime dependencies in dedicated chunks.
                // This reduces hot chunk warnings and improves incremental cache reuse.
                /** Keep deferred viewers and syntax highlighting out of startup dependencies. */
                manualChunks(id) {
                    if (!normalizePath(id).includes('/node_modules/')) {
                        return;
                    }
                    if (hasNodeModulePackage(id, '@novnc/novnc')) {
                        return 'novnc';
                    }
                    if (
                        [
                            'react-syntax-highlighter',
                            'refractor',
                            'prismjs',
                            'highlight.js',
                            'lowlight',
                        ].some((name) => hasNodeModulePackage(id, name))
                    ) {
                        return 'syntax-highlighter';
                    }
                    if (
                        hasNodeModulePackage(id, '@codemirror') ||
                        hasNodeModulePackage(id, '@lezer') ||
                        hasNodeModulePackage(id, 'codemirror')
                    ) {
                        return 'codemirror';
                    }
                    if (hasNodeModulePackage(id, '@xterm/addon-webgl')) {
                        return 'xterm-webgl';
                    }
                    if (hasNodeModulePackage(id, '@xterm/addon-ligatures')) {
                        return 'xterm-ligatures';
                    }
                    if (hasNodeModulePackage(id, '@xterm') || hasNodeModulePackage(id, 'xterm')) {
                        return 'xterm';
                    }
                    if (
                        hasNodeModulePackage(id, 'react') ||
                        hasNodeModulePackage(id, 'react-dom') ||
                        hasNodeModulePackage(id, 'react-is') ||
                        hasNodeModulePackage(id, 'scheduler')
                    ) {
                        return 'react-vendor';
                    }
                    // Let Rollup keep feature-only dependencies with their dynamic entry points.
                    return undefined;
                },
            },
        },
    },

    worker: {
        format: 'es',
    },
});
