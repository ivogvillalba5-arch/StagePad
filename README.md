# Remanso

Pads, metrónomo y lista de temas para tocar en vivo. Pensada para que la maneje cualquiera del equipo de multimedia, desde el celular o la computadora.

**Probala en:** https://ivogvillalba5-arch.github.io/StagePad/

## Cómo se usa

1. Elegí un tema de la lista: el tono y el tempo se ponen solos.
2. Tocá **Play**. Podés empezar con todo, solo con el pad o solo con el metrónomo.
3. Tocá **Siguiente**: el pad cambia de tono suavemente, sin cortarse.

En el celular, las opciones se recorren deslizando al costado.

## Qué más hace

- Ocho sonidos de pad, tres tipos de acorde y tres alturas, que se guardan en cada tema.
- Arpegio digital a tiempo con el tema: cuatro sonidos (piano, arpa, campana y saw), cuatro dibujos y tres figuras. Puede ir variando solo, con pocos o muchos cambios.
- Arpegios propios: se dibujan con el dedo en una grilla de 2 a 16 pasos, siguen el tono y viajan con la lista al compartirla.
- Brillo, movimiento, eco de sala y velocidad de cambio entre tonos.
- Notas en los dos sistemas: Do (C), Re (D), Mi (E).
- Compartir la lista con un enlace o guardarla como archivo.
- Salida separada: metrónomo a la izquierda, pad a la derecha.
- Pedal MIDI (Chrome o Edge). Notas 60, 61 y 62, o CC 20, 21 y 22: anterior, siguiente y play.
- Se instala como app y funciona sin internet.

Atajos: Espacio, play o parar. Flechas, cambiar de tema. M, metrónomo. P, pad. A, arpegio. T, marcar tempo.

## Para modificarla

Hecha con React, Tailwind CSS y Web Audio API. Las librerías y las tipografías están incluidas, no hace falta internet para usarla.

- `app.js`: el sonido y la interfaz.
- `estilos.fuente.css` y `tailwind.config.js`: el diseño. Si cambiás clases, volvé a generar `estilos.css`:
  `npx tailwindcss@3.4.17 -i estilos.fuente.css -o estilos.css --minify`
- El enlace y los nombres internos siguen siendo `StagePad`, el nombre anterior, para no perder los temas guardados.
- `sw.js`: al publicar cambios, subí el número de versión.

Desarrollada con ayuda de Claude (IA). React y htm tienen licencias MIT y Apache 2.0; las tipografías, SIL Open Font License.
