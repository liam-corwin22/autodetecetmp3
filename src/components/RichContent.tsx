import { parseContentBlocks } from '../lib/content';

interface RichContentProps {
  body: string;
}

export function RichContent({ body }: RichContentProps) {
  const blocks = parseContentBlocks(body);

  return (
    <div className="space-y-5 max-w-[70ch]">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <h2
              key={idx}
              className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-[#F1F3F6] pt-2 first:pt-0"
            >
              {block.text}
            </h2>
          );
        }
        if (block.type === 'list') {
          return (
            <ul
              key={idx}
              className="space-y-2 pl-5 list-disc marker:text-[#C2410C] dark:marker:text-[#F97316]"
            >
              {block.items.map((item, itemIdx) => (
                <li
                  key={itemIdx}
                  className="text-sm sm:text-[15px] leading-relaxed text-slate-700 dark:text-[#CBD5E1]"
                >
                  {item}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p
            key={idx}
            className="text-sm sm:text-[15px] leading-relaxed text-slate-700 dark:text-[#CBD5E1]"
          >
            {block.text}
          </p>
        );
      })}
    </div>
  );
}
