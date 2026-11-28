# PAUSA — Sistema inteligente de detección de fatiga y recomendación de descansos

Aplicación web del lado del cliente (SPA) desarrollada con React 19, TypeScript 7, Vite 8 y MediaPipe Tasks Vision 1.2.3. Combina monitoreo facial guiado de dos minutos, cinco pruebas cognitivas breves (PVT breve, Stroop, Go/No-Go, N-Back y KSS), autoevaluación subjetiva y tiempo de actividad para emitir recomendaciones orientativas de descanso.

> **Aviso:** PAUSA es una herramienta orientativa de autocuidado alineada al ODS 3 (Salud y bienestar). No es un dispositivo médico ni certifica aptitud para conducir, trabajar u operar maquinaria.

## Versión en línea
https://pausa-app.ai.studio/

## Requisitos previos
- Node.js 20+ (`npm`)
- Navegador moderno (Google Chrome o Microsoft Edge) y cámara web para el monitoreo facial

## Instalación y ejecución local

```bash
git clone [https://github.com/Williamscuchito/PAUSA-Sistema-Antifatiga.git](https://github.com/Williamscuchito/PAUSA-Sistema-Antifatiga.git)
cd PAUSA-Sistema-Antifatiga
npm install
npm run dev
