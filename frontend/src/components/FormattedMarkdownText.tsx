// Helper to convert inline **bold** into <strong> tags
export function renderInlineMarkdown(text: string) {
  if (!text) return null;
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-bold text-main">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

// Markdown Formatter for AI generated text (replaces **headers** and bullets without raw stars)
export function FormattedMarkdownText({ content }: { content?: string | null }) {
  if (!content) return null;

  // Normalize string and split into paragraph blocks
  const blocks = content.split(/\n\s*\n/);

  return (
    <div className="space-y-2">
      {blocks.map((block, blockIdx) => {
        const trimmedBlock = block.trim();
        if (!trimmedBlock) return null;

        const lines = trimmedBlock.split('\n');

        return (
          <div key={blockIdx} className="space-y-1">
            {lines.map((line, lineIdx) => {
              const trimmedLine = line.trim();
              if (!trimmedLine) return null;

              // Case A: Dedicated Header line e.g., "**Overall Verdict**"
              if (/^\*\*[^*]+\*\*$/.test(trimmedLine)) {
                const headerText = trimmedLine.replace(/^\*\*|\*\*$/g, '');
                return (
                  <h4 key={lineIdx} className="font-extrabold text-base text-main mt-3 mb-1 tracking-tight">
                    {headerText}
                  </h4>
                );
              }

              // Case B: Bullet item e.g., "• Data collected: ..." or "- Data collected: ..." or "* Data collected: ..."
              if (/^[•\-*]\s+/.test(trimmedLine)) {
                const rawItem = trimmedLine.replace(/^[•\-*]\s+/, '');
                return (
                  <div key={lineIdx} className="flex items-start gap-2 text-sm leading-relaxed my-1 pl-1">
                    <span className="text-brand-400 font-bold select-none text-base leading-none mt-0.5">•</span>
                    <div className="flex-1">{renderInlineMarkdown(rawItem)}</div>
                  </div>
                );
              }

              // Case C: Standard paragraph / text line
              return (
                <p key={lineIdx} className="text-sm leading-relaxed my-1">
                  {renderInlineMarkdown(trimmedLine)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export default FormattedMarkdownText;
