import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ميزان',
  description: 'نظّم دخلك ومصروفك: تقسيم تلقائي على الحصص ومصفوفة أولويات',
  manifest: './manifest.webmanifest',
  icons: { icon: './icons/favicon.png', apple: './icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'ميزان', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  themeColor: '#0D100A',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var m=localStorage.getItem('mizan-theme');var l=m==='light'||(m!=='dark'&&matchMedia('(prefers-color-scheme: light)').matches);document.documentElement.dataset.theme=l?'light':'dark';var t=document.querySelector('meta[name=theme-color]');if(t)t.setAttribute('content',l?'#F5F1E2':'#0D100A')}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
