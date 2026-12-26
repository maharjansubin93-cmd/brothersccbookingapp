import './globals.css';

export const metadata = {
  title: process.env.APP_NAME || 'Brothers Carpet & Pest Solutions System',
  robots: { index: false, follow: false },
  // Home screen icons: iPhones use the apple one, Android phones the ones listed in the manifest.
  icons: { icon: process.env.FAVICON_URL || '/icons/favicon-48.png', apple: '/icons/apple-touch-icon.png' },
  manifest: '/manifest.webmanifest',
  other: { 'apple-mobile-web-app-title': 'Brothers' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en-AU">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Sora:wght@600;700;800&display=swap"
        />
      </head>
      <body>
        {/* Slowly drifting colours behind every page (see "Living colour" in globals.css) */}
        <div className="sky" aria-hidden="true"><i /><i /><i /></div>
        {children}
      </body>
    </html>
  );
}
