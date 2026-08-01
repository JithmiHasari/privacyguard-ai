import { Readability } from '@mozilla/readability';
import { JSDOM } from 'jsdom';
import * as cheerio from 'cheerio';
import type { ExtractedContent } from '../../types/index.js';
import { truncate } from '../../utils/helpers.js';

export function extractContent(html: string, url: string): ExtractedContent {
  const dom = new JSDOM(html, { url });
  const document = dom.window.document;

  // Remove noise elements before extraction
  const removeSelectors = [
    'nav', 'header', 'footer', 'aside', 'script', 'style', 'noscript',
    'iframe', '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
    '.cookie-banner', '.cookie-consent', '#cookie-notice', '#onetrust-banner-sdk',
    '.gdpr-banner', '.privacy-banner', '[class*="cookie"]', '[id*="cookie"]',
    '.advertisement', '.ad-container', '[class*="sidebar"]',
  ];

  for (const selector of removeSelectors) {
    document.querySelectorAll(selector).forEach((el) => el.remove());
  }

  let title = '';
  let textContent = '';
  const headings: string[] = [];
  const paragraphs: string[] = [];
  const lists: string[][] = [];
  const tables: string[][] = [];

  try {
    const reader = new Readability(document);
    const article = reader.parse();

    if (article) {
      title = article.title || '';
      textContent = article.textContent || '';

      const articleDom = new JSDOM(article.content || '');
      const articleDoc = articleDom.window.document;

      articleDoc.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => {
        const text = h.textContent?.trim();
        if (text) headings.push(text);
      });

      articleDoc.querySelectorAll('p').forEach((p) => {
        const text = p.textContent?.trim();
        if (text && text.length > 20) paragraphs.push(truncate(text, 2000));
      });

      articleDoc.querySelectorAll('ul, ol').forEach((list) => {
        const items: string[] = [];
        list.querySelectorAll('li').forEach((li) => {
          const text = li.textContent?.trim();
          if (text) items.push(truncate(text, 500));
        });
        if (items.length > 0) lists.push(items);
      });

      articleDoc.querySelectorAll('table').forEach((table) => {
        const rows: string[] = [];
        table.querySelectorAll('tr').forEach((tr) => {
          const cells = Array.from(tr.querySelectorAll('td, th'))
            .map((c) => c.textContent?.trim() || '')
            .filter(Boolean);
          if (cells.length > 0) rows.push(cells.join(' | '));
        });
        if (rows.length > 0) tables.push(rows);
      });
    }
  } catch {
    // Fallback to cheerio extraction
  }

  if (!textContent || textContent.length < 100) {
    const $ = cheerio.load(html);
    $('script, style, nav, footer, header, aside, .cookie-banner, #cookie-notice').remove();

    title = $('title').text().trim() || $('h1').first().text().trim();

    $('h1, h2, h3, h4, h5, h6').each((_, el) => {
      const text = $(el).text().trim();
      if (text) headings.push(text);
    });

    $('p').each((_, el) => {
      const text = $(el).text().trim();
      if (text && text.length > 20) paragraphs.push(truncate(text, 2000));
    });

    $('ul, ol').each((_, el) => {
      const items: string[] = [];
      $(el).find('li').each((__, li) => {
        const text = $(li).text().trim();
        if (text) items.push(truncate(text, 500));
      });
      if (items.length > 0) lists.push(items);
    });

    textContent = paragraphs.join('\n\n');
  }

  return {
    title,
    headings: headings.slice(0, 50),
    paragraphs: paragraphs.slice(0, 100),
    lists: lists.slice(0, 20),
    tables: tables.slice(0, 10),
    textContent: truncate(textContent, 15000),
    wordCount: textContent.split(/\s+/).filter(Boolean).length,
  };
}

export function contentForLLM(content: ExtractedContent, maxWords = 1500): string {
  const parts: string[] = [];

  if (content.title) parts.push(`Title: ${content.title}`);
  if (content.headings.length) {
    parts.push(`Headings:\n${content.headings.slice(0, 15).join('\n')}`);
  }
  if (content.paragraphs.length) {
    parts.push(`Content:\n${content.paragraphs.slice(0, 20).join('\n\n')}`);
  }

  let result = parts.join('\n\n');
  const words = result.split(/\s+/);
  if (words.length > maxWords) {
    result = words.slice(0, maxWords).join(' ') + '...';
  }

  return result;
}
