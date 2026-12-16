import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import isotipo from "@/components/logos/pentaboticono-removebg-preview.png";
import { RequestedPath } from "@/components/not-found/RequestedPath";
import { waLink } from "@/lib/links";
import "@/components/not-found/not-found.css";

export const metadata: Metadata = {
  title: "Página no encontrada",
};

/** Misma página 404 que el panel (apps/web/src/pages/NotFoundPage.tsx). */
export default function NotFound() {
  return (
    <div className="nf min-h-[calc(100dvh-4rem)]">
      <div className="nf-codigo" role="img" aria-label="404">
        <span aria-hidden>4</span>
        <Image src={isotipo} alt="" priority />
        <span aria-hidden>4</span>
      </div>
      <h1 className="nf-titulo">No encontramos esta página</h1>

      <div className="nf-chat">
        <p className="nf-burbuja nf-burbuja--persona">
          <RequestedPath />
        </p>
        <p className="nf-burbuja nf-burbuja--bot">
          Esa página no existe o cambió de lugar. Fijate si el link está bien escrito, o seguí por acá:
        </p>
        <div className="nf-acciones">
          <Link href="/" className="nf-accion nf-accion--principal">
            Ir al inicio
          </Link>
          <a href={waLink("Hola, no encuentro una página del sitio.")} className="nf-accion">
            Hablar con una persona
          </a>
        </div>
      </div>
    </div>
  );
}
