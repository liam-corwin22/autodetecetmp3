import { ArrowLeft } from 'lucide-react';
import type { LegalPageId } from '../types';

interface LegalPageViewProps {
  page: LegalPageId;
  onSelectPage: (page: LegalPageId) => void;
  onBack: () => void;
}

interface LegalSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

interface LegalDoc {
  title: string;
  summary: string;
  updated: string;
  sections: LegalSection[];
}

const PAGE_TABS: Array<{ id: LegalPageId; label: string }> = [
  { id: 'about', label: 'About' },
  { id: 'terms', label: 'Terms of Use' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'dmca', label: 'Copyright & DMCA' },
  { id: 'cookies', label: 'Cookie Policy' },
  { id: 'disclaimer', label: 'Disclaimer' },
];

const LEGAL_DOCS: Record<LegalPageId, LegalDoc> = {
  about: {
    title: 'About SoundFetch',
    summary: 'A clean, straightforward tool for searching audio, converting local files to MP3, editing tags, and organizing your library.',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'What This App Does',
        paragraphs: [
          'SoundFetch helps you search for audio, preview tracks, convert your own audio or video files into standard MP3 files, and download individual tracks or a ZIP archive of your library.',
          'Every file is processed sequentially (one at a time) so conversions remain reliable, properly formatted, and ready to play on desktop and mobile devices.',
        ],
      },
      {
        heading: 'Key Features',
        paragraphs: ['SoundFetch focuses on practical everyday audio tasks without accounts or unnecessary clutter:'],
        bullets: [
          'Unified audio search and single or multi-track queue processing.',
          'Local audio and video to MP3 conversion with custom bitrate, sample rate, and trimming.',
          'Built-in ID3 tag editing for title, artist, album, genre, and year.',
          'Single-file MP3 downloads and instant ZIP downloads for all or selected tracks.',
          'Optional light and dark mode saved directly in your browser.',
        ],
      },
      {
        heading: 'Responsible Use',
        paragraphs: [
          'SoundFetch does not host or own third-party audio found through public search results. You are responsible for making sure you have the right or permission to download, convert, or store any audio you choose to process.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Use',
    summary: 'Plain-language rules for using SoundFetch responsibly and safely.',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: '1. Accepting These Terms',
        paragraphs: [
          'By opening or using SoundFetch, you agree to follow these terms. If you do not agree with them, please do not use the service.',
        ],
      },
      {
        heading: '2. Acceptable Use',
        paragraphs: [
          'You may use SoundFetch for lawful personal or authorized purposes only. When using the app, you agree not to:',
        ],
        bullets: [
          'Download, convert, or share copyrighted material unless you own the rights or have clear permission from the copyright holder.',
          'Upload harmful, illegal, or malicious files to the converter.',
          'Attempt to overload, disrupt, bypass security checks, or abuse the server or external audio services.',
          'Use automated bots or scripts to scrape or spam requests against this app.',
        ],
      },
      {
        heading: '3. Your Content and Responsibility',
        paragraphs: [
          'Any file you upload or track you choose to convert is your responsibility. You confirm that you hold the necessary rights or permissions for that audio.',
        ],
      },
      {
        heading: '4. Service Availability',
        paragraphs: [
          'SoundFetch relies on server resources and third-party audio sources that may change, slow down, or become unavailable at any time. We do not guarantee uninterrupted access or that every link will convert successfully.',
        ],
      },
      {
        heading: '5. Limitation of Liability',
        paragraphs: [
          'SoundFetch is provided "as is" without warranties of any kind. To the fullest extent allowed by law, the operators of this app are not liable for data loss, failed conversions, third-party outages, or damages resulting from your use of the service.',
        ],
      },
      {
        heading: '6. Changes to These Terms',
        paragraphs: [
          'We may update these terms when features change. The latest version and update date are always shown at the top of this page.',
        ],
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    summary: 'We keep things simple: no user accounts, no ad tracking, and clear control over your files.',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'Information We Do Not Collect',
        paragraphs: [
          'SoundFetch does not require registration, login credentials, payment details, or personal profiles. We do not sell, rent, or share personal information with advertisers or data brokers.',
        ],
      },
      {
        heading: 'Data Saved While You Use the App',
        paragraphs: ['Only the minimum information needed to run the app is stored:'],
        bullets: [
          'Your saved MP3 files, artwork thumbnails, and ID3 tag metadata are stored in the app’s local library folder on the server so you can play, edit, and download them.',
          'Temporary upload and conversion files are removed automatically once processing finishes or when the server restarts.',
          'Your theme choice (light or dark mode) is stored locally in your own browser.',
        ],
      },
      {
        heading: 'External Requests',
        paragraphs: [
          'When you search for audio or open a preview link, your server sends a search or media request to external public audio services to return results and streams. Those third-party services operate under their own privacy policies.',
        ],
      },
      {
        heading: 'Deleting Your Files',
        paragraphs: [
          'You can delete any saved MP3 track from the MP3 Library and remove finished or waiting items from the Conversion Queue at any time. Deleting a track removes its file and library entry from the server disk.',
        ],
      },
      {
        heading: 'Security',
        paragraphs: [
          'We restrict file paths, validate uploaded media types, and sanitize file names to help protect your server and downloads. Still, no online service can promise absolute security, so avoid uploading confidential or sensitive personal recordings.',
        ],
      },
    ],
  },
  dmca: {
    title: 'Copyright & DMCA',
    summary: 'We respect the work of artists, podcasters, and creators. Here is how copyright and removal requests are handled.',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'Respect for Creators',
        paragraphs: [
          'Audio recordings, music, podcasts, and videos found through public search belong to their respective creators, labels, or publishers. SoundFetch does not grant any license to copy, redistribute, or publicly perform third-party works.',
        ],
      },
      {
        heading: 'Before You Fetch or Convert',
        paragraphs: [
          'Please make sure you have the legal right to save or convert a track. Common valid uses include:',
        ],
        bullets: [
          'Your own original recordings, voice notes, or video projects.',
          'Audio released in the public domain or under an open license (such as Creative Commons) that permits downloading and reuse.',
          'Content where the creator or rights holder gave you explicit permission.',
        ],
      },
      {
        heading: 'How to Submit a Takedown Request',
        paragraphs: [
          'If you are a copyright owner (or authorized to act on one’s behalf) and believe content hosted or stored through this instance infringes your copyright, please contact the site administrator with:',
        ],
        bullets: [
          'Your name and contact information (email address or mailing address).',
          'A clear description of the copyrighted work you believe was infringed.',
          'The exact URL or file reference identifying the material in question.',
          'A good-faith statement that the use is not authorized by the copyright owner, its agent, or the law.',
          'A statement that the information in your notice is accurate and that you are authorized to act for the owner.',
        ],
      },
      {
        heading: 'How Requests Are Handled',
        paragraphs: [
          'Upon receiving a valid notice, the administrator of this SoundFetch deployment will promptly review and remove any infringing file stored locally on the server.',
        ],
      },
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    summary: 'SoundFetch does not use advertising cookies or cross-site tracking.',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'What Browser Storage We Use',
        paragraphs: [
          'SoundFetch uses only essential browser storage to remember basic preferences so the app feels consistent each time you visit.',
        ],
        bullets: [
          'Theme preference (soundfetch-theme): remembers whether you selected Light Mode or Dark Mode.',
        ],
      },
      {
        heading: 'What We Do Not Use',
        paragraphs: ['SoundFetch does not set:'],
        bullets: [
          'Advertising or retargeting cookies.',
          'Third-party analytics or behavioral tracking pixels.',
          'Social media profiling cookies.',
        ],
      },
      {
        heading: 'Third-Party Embedded Content',
        paragraphs: [
          'If you choose to open an embedded video preview or click an external link, the third-party website may use its own cookies or storage according to its privacy policy. Embedded previews use privacy-enhanced mode where supported.',
        ],
      },
      {
        heading: 'Managing Your Preferences',
        paragraphs: [
          'You can clear your browser’s site data or local storage at any time in your browser settings. Clearing it will simply reset the theme preference back to the default.',
        ],
      },
    ],
  },
  disclaimer: {
    title: 'Disclaimer',
    summary: 'Important plain-language notes about third-party audio sources, accuracy, and reliability.',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'Third-Party Content',
        paragraphs: [
          'SoundFetch displays search results, metadata, artwork, and links retrieved from independent third-party services. We do not create, verify, endorse, or control that external content.',
        ],
      },
      {
        heading: 'Audio Quality and Availability',
        paragraphs: [
          'Track availability, playback speed, duration accuracy, and conversion success depend on external networks and source formats. Some tracks or live streams may be restricted, unavailable, or fail to convert.',
        ],
      },
      {
        heading: 'No Legal or Professional Advice',
        paragraphs: [
          'The information provided on these legal pages is written in plain language for general clarity and does not constitute formal legal advice. If you deploy SoundFetch publicly for your organization or users, review your policies with a qualified legal professional to match your local laws.',
        ],
      },
      {
        heading: 'No Warranty',
        paragraphs: [
          'This software and service are provided "as is" without any guarantee of uptime, error-free operation, or fitness for a particular purpose. Always keep backups of important audio files you convert.',
        ],
      },
    ],
  },
};

export function LegalPageView({ page, onSelectPage, onBack }: LegalPageViewProps) {
  const doc = LEGAL_DOCS[page];

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to app</span>
        </button>

        {/* Quick switcher across all legal pages */}
        <div
          role="tablist"
          aria-label="Legal pages"
          className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-white/[0.07] pb-4"
        >
          {PAGE_TABS.map((tab) => {
            const active = tab.id === page;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPage(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#C2410C] text-white dark:bg-[#F97316] dark:text-[#0C0F14]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-[#C4CBD6] dark:hover:bg-white/[0.12]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Document content */}
      <article className="rounded-2xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-6 sm:p-10 space-y-8">
        <header className="space-y-3 border-b border-slate-100 dark:border-white/[0.06] pb-6">
          <div className="text-xs font-mono-tabular text-slate-500 dark:text-[#6B7485]">
            Last updated: {doc.updated}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]">
            {doc.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-[#98A2B3] leading-relaxed max-w-[70ch]">
            {doc.summary}
          </p>
        </header>

        <div className="space-y-7 max-w-[70ch]">
          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F1F3F6]">
                {section.heading}
              </h2>
              {section.paragraphs.map((text, idx) => (
                <p
                  key={idx}
                  className="text-sm leading-relaxed text-slate-700 dark:text-[#CBD5E1]"
                >
                  {text}
                </p>
              ))}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="space-y-2 pl-5 list-disc marker:text-[#C2410C] dark:marker:text-[#F97316]">
                  {section.bullets.map((bullet, idx) => (
                    <li
                      key={idx}
                      className="text-sm leading-relaxed text-slate-700 dark:text-[#CBD5E1]"
                    >
                      {bullet}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </article>
    </div>
  );
}
