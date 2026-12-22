// The picture in a link's preview (WhatsApp, Viber, Slack…). A page that sets its own openGraph loses the one from
// app/opengraph-image.png (Next replaces the whole object), and the chat app then picks any image off the page: so
// every page with its own preview text spreads these in.
const image = { url: "/opengraph-image.png", width: 1200, height: 630, alt: "Slate n' Frame" };

export const shareOpenGraph = { type: "website" as const, siteName: "Slate n' Frame", images: [image] };
export const shareTwitter = { card: "summary_large_image" as const, images: [image] };
