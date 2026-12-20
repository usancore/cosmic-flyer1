# Cosmic Flyer v1.0 - Andromeda 2027

**Creado por Teite Studio Interactive**

Aplicación móvil ligera para Android construida con **Tauri v2 + Vanilla JS + Vite + Three.js + mp4-muxer**.

## Compilación automática en GitHub Actions (.apk)
1. Sube este proyecto a un repositorio en GitHub.
2. Ejecuta un tag `v1.0.0` (`git tag v1.0.0 && git push origin v1.0.0`) o ve a la pestaña **Actions** → **Build Android APK (Tauri v2)** → **Run workflow**.
3. Descarga el `.apk` compilado desde los **Artifacts** de la ejecución.

## Desarrollo local
```bash
npm install
npm run dev
```
Para compilar Android localmente:
```bash
npm run android:init
npm run android:build
```
