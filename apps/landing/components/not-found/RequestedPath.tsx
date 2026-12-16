"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

function readPath() {
  let path = window.location.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Dirección con % mal formados: se muestra tal cual
  }
  // El sitio agrega "/" al final de cada dirección; acá sobra
  path = path.replace(/(.)\/+$/, "$1");
  return path.length > 60 ? `${path.slice(0, 60)}…` : path;
}

/**
 * Lo que "pidió" la persona. El sitio se exporta estático (un solo 404.html para todas
 * las direcciones), así que la dirección recién se conoce en el navegador.
 */
export function RequestedPath() {
  const path = useSyncExternalStore(subscribe, readPath, () => "");
  return <>{path ? `Hola, busco ${path}` : "Hola, busco una página"}</>;
}
