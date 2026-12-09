// src/lib/og/ogImage.tsx
//
// The link-preview pictures (Open Graph / Twitter) for the site, 1200 × 630.
//
//   ogImage()                      The default: the Phoenix skyline from the
//                                  home page hero, darkened, with the Nier
//                                  logo and "Nier Transportation" centred.
//   ogImage({ background, title }) A page's own: its hero picture, the logo
//                                  top left and the page's title bottom right.
//
// Each page's opengraph-image.tsx calls one of these. Next renders them at
// build time, so the pictures here are read from disk then.

import { ImageResponse } from "next/og";
import { readFile, readdir } from "fs/promises";
import path from "path";
import sharp from "sharp";
import type { StaticImageData } from "next/image";

export const OG_SIZE = { width: 1200, height: 630 };

/** The home page's mobile hero (the Phoenix skyline), cut to 1200 × 630. */
export const DEFAULT_OG_BACKGROUND = "images/og/default.jpg";

/** A picture under /public ("images/other/Wekopa.jpg"), or an imported one. */
export type OgBackground = string | StaticImageData | null | undefined;

// The backgrounds are read while the site builds, from paths only known
// then. turbopackIgnore keeps the build from packing all of /public (its
// videos are hundreds of MB) into every server function to cover them;
// Vercel refuses functions over 250 MB.
const PUBLIC_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), "public");

// ─── Fonts (Inter, as on the site; satori can't read woff2) ─────────────────
// The full Inter (inter-ui 3.19, OFL), so letters like the ū in Denū work.
let fontsPromise: Promise<
  { name: string; data: Buffer; weight: 600 | 800; style: "normal" }[]
> | null = null;

function loadFonts() {
  // new URL(..., import.meta.url) is how the bundler ships a file next to
  // this module: exactly these two, nothing else.
  fontsPromise ??= Promise.all([
    readFile(new URL("./fonts/Inter-SemiBold.woff", import.meta.url)),
    readFile(new URL("./fonts/Inter-ExtraBold.woff", import.meta.url)),
  ]).then(([semi, extra]) => [
    { name: "Inter", data: semi, weight: 600 as const, style: "normal" as const },
    { name: "Inter", data: extra, weight: 800 as const, style: "normal" as const },
  ]);
  return fontsPromise;
}

// ─── Backgrounds ────────────────────────────────────────────────────────────
// An imported picture's src is its build copy ("/_next/static/media/
// airport4.048bc28e.jpg"); its original under /public/images has the same
// name without the hash.
let publicIndex: Promise<Map<string, string>> | null = null;

async function indexPublicImages() {
  const found = new Map<string, string>();
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(/* turbopackIgnore: true */ dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (!found.has(entry.name.toLowerCase())) {
        found.set(entry.name.toLowerCase(), full);
      }
    }
  };
  await walk(path.join(/* turbopackIgnore: true */ PUBLIC_DIR, "images"));
  return found;
}

async function backgroundFile(bg: OgBackground): Promise<string | null> {
  if (!bg) return null;
  if (typeof bg === "string") {
    return path.join(/* turbopackIgnore: true */ PUBLIC_DIR, bg.replace(/^\/+/, ""));
  }
  const name = path.basename(bg.src.split("?")[0]);
  const original = name.replace(/\.[0-9a-f]{6,}(\.[a-z0-9]+)$/i, "$1");
  publicIndex ??= indexPublicImages();
  return (await publicIndex).get(original.toLowerCase()) ?? null;
}

/** The picture as a 1200 × 630 JPEG data URL, or null if it can't be read. */
async function backgroundDataUrl(bg: OgBackground): Promise<string | null> {
  try {
    const file = await backgroundFile(bg);
    if (!file) return null;
    const jpeg = await sharp(file)
      .rotate()
      .resize(OG_SIZE.width, OG_SIZE.height, { fit: "cover" })
      .jpeg({ quality: 82 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}

// ─── Pieces ─────────────────────────────────────────────────────────────────
function NierLogo({ width }: { width: number }) {
  const height = Math.round((width * 996) / 1111);
  return (
    <svg width={width} height={height} viewBox='0 0 1111 996'>
      <path d='M0 98H269L912 741V995H723L292 553V995H0Z' fill='#ffffff' />
      <path d='M583 98H898V0L1110 210L898 437V319H583Z' fill='#ffffff' />
    </svg>
  );
}

function Background({ src }: { src: string | null }) {
  return src ? (
    // A plain <img> is what the picture renderer reads; next/image isn't.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=''
      width={OG_SIZE.width}
      height={OG_SIZE.height}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: OG_SIZE.width,
        height: OG_SIZE.height,
        objectFit: "cover",
      }}
    />
  ) : (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: OG_SIZE.width,
        height: OG_SIZE.height,
        backgroundImage: "linear-gradient(135deg, #1b1b1b 0%, #000000 100%)",
      }}
    />
  );
}

/** Longer titles get smaller type so they stay on two or three lines. */
function titleSize(title: string) {
  if (title.length <= 18) return 76;
  if (title.length <= 30) return 66;
  if (title.length <= 44) return 56;
  return 48;
}

// ─── The picture ────────────────────────────────────────────────────────────
export async function ogImage({
  background,
  title,
}: {
  background?: OgBackground;
  title?: string;
} = {}) {
  const [fonts, bg] = await Promise.all([
    loadFonts(),
    backgroundDataUrl(background ?? DEFAULT_OG_BACKGROUND).then(
      async (src) => src ?? (await backgroundDataUrl(DEFAULT_OG_BACKGROUND)),
    ),
  ]);

  const frame = {
    position: "relative" as const,
    display: "flex",
    width: OG_SIZE.width,
    height: OG_SIZE.height,
    fontFamily: "Inter",
    color: "#ffffff",
    backgroundColor: "#000000",
  };

  if (!title) {
    return new ImageResponse(
      (
        <div style={frame}>
          <Background src={bg} />
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: OG_SIZE.width,
              height: OG_SIZE.height,
              backgroundColor: "rgba(0, 0, 0, 0.3)",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: OG_SIZE.width,
              height: OG_SIZE.height,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <NierLogo width={168} />
            <div
              style={{
                marginTop: 36,
                fontSize: 64,
                fontWeight: 600,
                letterSpacing: -1.5,
              }}
            >
              Nier Transportation
            </div>
          </div>
        </div>
      ),
      { ...OG_SIZE, fonts },
    );
  }

  return new ImageResponse(
    (
      <div style={frame}>
        <Background src={bg} />
        {/* Darker in the two corners that carry the logo and the title. */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: OG_SIZE.width,
            height: OG_SIZE.height,
            backgroundImage:
              "linear-gradient(135deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.2) 40%, rgba(0,0,0,0.25) 55%, rgba(0,0,0,0.78) 100%)",
          }}
        />
        <div style={{ position: "absolute", top: 56, left: 64, display: "flex" }}>
          <NierLogo width={84} />
        </div>
        <div
          style={{
            position: "absolute",
            right: 64,
            bottom: 56,
            width: 860,
            display: "flex",
            justifyContent: "flex-end",
            textAlign: "right",
            fontSize: titleSize(title),
            fontWeight: 800,
            lineHeight: 1.04,
            letterSpacing: -2,
          }}
        >
          {title}
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts },
  );
}
