export function bootstrap(patch) {
  patch('bootstrap.index', 'index.ts', [
    ['import "@expo/metro-runtime";', 'import "@expo/metro-runtime";\nimport "./src/vscode/bootstrap";'],
  ])
  patch('bootstrap.open-external-url', 'src/utils/open-external-url.ts', [
    ['import * as Linking', 'import { openExternal } from "@/vscode/bootstrap";\nimport * as Linking'],
    ['window.open(url, "_blank", "noopener,noreferrer");', 'openExternal(url);'],
  ])
}
