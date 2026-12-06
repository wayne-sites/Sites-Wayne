import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";

export const alt = `${siteConfig.name} — ${siteConfig.slogan}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "66px 78px",
          color: "#20221f",
          backgroundColor: "#f1f0eb",
          fontFamily: "Arial, Helvetica, sans-serif",
          border: "1px solid #deded6",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                width: 56,
                height: 56,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#20221f",
                color: "#f1f0eb",
                fontSize: 34,
                fontWeight: 800,
                borderRadius: 4,
              }}
            >
              N
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 4 }}>NEXUS</div>
              <div style={{ marginTop: 4, fontSize: 12, fontWeight: 700, letterSpacing: 5, color: "#777a73" }}>BRASIL</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "#777a73", letterSpacing: 2 }}>
            <div style={{ width: 28, height: 2, backgroundColor: "#b84d31" }} />
            PLATAFORMA DIGITAL
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", maxWidth: 930 }}>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 3, color: "#b84d31" }}>PROJETOS EM MOVIMENTO</div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 22, fontSize: 76, lineHeight: 1.02, fontWeight: 800, letterSpacing: -4 }}>
            <span>Organize.</span>
            <span style={{ color: "#b84d31" }}>Construa.</span>
            <span>Faça acontecer.</span>
          </div>
          <div style={{ marginTop: 23, maxWidth: 760, fontSize: 23, lineHeight: 1.35, color: "#696c65" }}>
            {siteConfig.description}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 17, borderTop: "1px solid #d8d8d0", color: "#777a73", fontSize: 14 }}>
          <span>SITES WAYNE <span style={{ color: "#b84d31" }}> / </span> NEXUS BRASIL</span>
          <span>PROJETOS · FERRAMENTAS · SOLUÇÕES</span>
        </div>
      </div>
    ),
    size,
  );
}
