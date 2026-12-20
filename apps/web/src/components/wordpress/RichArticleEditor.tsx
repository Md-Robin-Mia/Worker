'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { sanitizeWordPressArticleHtml } from '@newswork/shared';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Eye,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Underline,
} from 'lucide-react';

interface RichArticleEditorProps {
  id?: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  wordCount: number;
  charCount: number;
}

const TEXT_COLORS = [
  { label: 'Ink Black', hex: '#0F172A' },
  { label: 'Breaking Red', hex: '#DC2626' },
  { label: 'Royal Blue', hex: '#2563EB' },
  { label: 'Emerald', hex: '#059669' },
  { label: 'Amber Gold', hex: '#D97706' },
  { label: 'Deep Purple', hex: '#7C3AED' },
  { label: 'Muted Slate', hex: '#475569' },
];

const HIGHLIGHT_COLORS = [
  { label: 'Yellow Highlight', hex: '#FEF08A' },
  { label: 'Soft Blue', hex: '#DBEAFE' },
  { label: 'Soft Rose', hex: '#FFE4E6' },
  { label: 'Soft Mint', hex: '#D1FAE5' },
];

type BlockTag = 'p' | 'h2' | 'h3' | 'h4' | 'blockquote';

export function RichArticleEditor({
  id = 'wp-post-content',
  value,
  onChange,
  placeholder = 'Write or paste the news article body here...',
  wordCount,
  charCount,
}: RichArticleEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastEmittedRef = useRef<string>(value);

  const [mode, setMode] = useState<'visual' | 'html'>('visual');
  const [activeBlock, setActiveBlock] = useState<BlockTag>('p');
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    unorderedList: false,
    orderedList: false,
  });

  const [selectedTextColor, setSelectedTextColor] = useState('#DC2626');
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [highlightMenuOpen, setHighlightMenuOpen] = useState(false);
  const [linkBarOpen, setLinkBarOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const isEmpty = !value.replace(/<[^>]*>/g, '').trim();
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 200));

  useEffect(() => {
    if (mode !== 'visual' || !editorRef.current) return;
    if (value !== lastEmittedRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value ? sanitizeWordPressArticleHtml(value) : '';
      lastEmittedRef.current = value;
    }
  }, [value, mode]);

  useEffect(() => {
    if (mode === 'visual' && editorRef.current) {
      const sanitized = value ? sanitizeWordPressArticleHtml(value) : '';
      if (editorRef.current.innerHTML !== sanitized) {
        editorRef.current.innerHTML = sanitized;
      }
    }
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  }, []);

  const restoreSelection = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  }, []);

  const syncToolbarState = useCallback(() => {
    if (mode !== 'visual' || !editorRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    if (!editorRef.current.contains(sel.anchorNode)) return;

    saveSelection();
    try {
      const rawBlock = String(document.queryCommandValue('formatBlock') || 'p')
        .replace(/[<>]/g, '')
        .toLowerCase();
      const nextBlock: BlockTag =
        rawBlock === 'h2' || rawBlock === 'h3' || rawBlock === 'h4' || rawBlock === 'blockquote'
          ? rawBlock
          : 'p';
      setActiveBlock(nextBlock);

      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strikeThrough: document.queryCommandState('strikeThrough'),
        unorderedList: document.queryCommandState('insertUnorderedList'),
        orderedList: document.queryCommandState('insertOrderedList'),
      });
    } catch {
      // Ignore queryCommandState errors in non-editable edge cases
    }
  }, [mode, saveSelection]);

  useEffect(() => {
    const handleSelectionChange = () => syncToolbarState();
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [syncToolbarState]);

  const emitEditorHtml = useCallback(() => {
    if (!editorRef.current) return;
    const rawHtml = editorRef.current.innerHTML;
    const textOnly = editorRef.current.textContent?.trim() || '';
    const nextValue =
      !textOnly && !/<hr\b/i.test(rawHtml)
        ? ''
        : sanitizeWordPressArticleHtml(rawHtml);
    lastEmittedRef.current = nextValue;
    onChange(nextValue);
  }, [onChange]);

  const execFormat = (command: string, commandValue?: string) => {
    if (mode !== 'visual') return;
    restoreSelection();
    try {
      document.execCommand('styleWithCSS', false, 'true');
    } catch {
      // Some browsers don't require styleWithCSS
    }
    document.execCommand(command, false, commandValue);
    emitEditorHtml();
    syncToolbarState();
  };

  const applyBlockFormat = (tag: BlockTag) => {
    setActiveBlock(tag);
    execFormat('formatBlock', tag === 'p' ? 'P' : tag.toUpperCase());
  };

  const applyTextColor = (hex: string) => {
    setSelectedTextColor(hex);
    setColorMenuOpen(false);
    execFormat('foreColor', hex);
  };

  const applyHighlightColor = (hex: string) => {
    setHighlightMenuOpen(false);
    execFormat('hiliteColor', hex);
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      setLinkError('Enter a link URL');
      return;
    }
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(withProto);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setLinkError('Use http:// or https:// links only');
        return;
      }
      execFormat('createLink', parsed.href);
      setLinkUrl('');
      setLinkBarOpen(false);
    } catch {
      setLinkError('Invalid URL format');
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const htmlData = e.clipboardData.getData('text/html');
    if (htmlData) {
      e.preventDefault();
      const safeHtml = sanitizeWordPressArticleHtml(htmlData);
      document.execCommand('insertHTML', false, safeHtml);
      emitEditorHtml();
    }
  };

  const switchMode = (nextMode: 'visual' | 'html') => {
    if (nextMode === mode) return;
    if (nextMode === 'html') {
      emitEditorHtml();
      setColorMenuOpen(false);
      setHighlightMenuOpen(false);
      setLinkBarOpen(false);
    } else {
      const sanitized = value ? sanitizeWordPressArticleHtml(value) : '';
      lastEmittedRef.current = sanitized;
      onChange(sanitized);
    }
    setMode(nextMode);
  };

  const toolbarBtnClass = (active: boolean) =>
    `inline-flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
      active
        ? 'bg-[#EEF2FF] text-[#3B55E6] ring-1 ring-[#4E6BFF]/30'
        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
          Article Content (Headlines, Bold, Color &amp; HTML) *
        </label>
        <span className="text-xs font-medium text-slate-500 tabular-nums">
          {wordCount} words
          <span aria-hidden="true"> · </span>
          {charCount} chars
          {wordCount > 0 && (
            <>
              <span aria-hidden="true"> · </span>
              ~{readingMinutes} min read
            </>
          )}
        </span>
      </div>

      <div className="overflow-visible rounded-2xl border border-slate-200/90 bg-white shadow-xs transition focus-within:border-[#4E6BFF] focus-within:ring-2 focus-within:ring-[#4E6BFF]/15">
        {/* Rich Formatting Toolbar */}
        <div
          role="toolbar"
          aria-label="Article formatting toolbar"
          className="flex flex-wrap items-center justify-between gap-1.5 rounded-t-2xl border-b border-slate-200/80 bg-slate-50/90 px-2.5 py-2"
        >
          <div className="flex flex-wrap items-center gap-1">
            {/* Block / Headline Selector */}
            <select
              aria-label="Text block or headline style"
              disabled={mode !== 'visual'}
              value={activeBlock}
              onMouseDown={() => saveSelection()}
              onChange={(e) => applyBlockFormat(e.target.value as BlockTag)}
              className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#4E6BFF] disabled:opacity-50"
            >
              <option value="p">Normal Text</option>
              <option value="h2">Headline (H2)</option>
              <option value="h3">Subheading (H3)</option>
              <option value="h4">Section (H4)</option>
              <option value="blockquote">Quote Block</option>
            </select>

            <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />

            {/* Quick Headline H2 toggle + Inline Formatting */}
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Toggle Headline H2"
              title="Headline (H2)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyBlockFormat(activeBlock === 'h2' ? 'p' : 'h2')}
              className={`${toolbarBtnClass(activeBlock === 'h2')} disabled:opacity-45`}
            >
              H2
            </button>

            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Bold"
              title="Bold (Ctrl+B)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('bold')}
              className={`${toolbarBtnClass(activeFormats.bold)} disabled:opacity-45`}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Italic"
              title="Italic (Ctrl+I)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('italic')}
              className={`${toolbarBtnClass(activeFormats.italic)} disabled:opacity-45`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Underline"
              title="Underline (Ctrl+U)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('underline')}
              className={`${toolbarBtnClass(activeFormats.underline)} disabled:opacity-45`}
            >
              <Underline className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Strikethrough"
              title="Strikethrough"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('strikeThrough')}
              className={`${toolbarBtnClass(activeFormats.strikeThrough)} disabled:opacity-45`}
            >
              <Strikethrough className="h-3.5 w-3.5" />
            </button>

            <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />

            {/* Text Color Picker */}
            <div className="relative">
              <button
                type="button"
                disabled={mode !== 'visual'}
                aria-label="Text color"
                aria-expanded={colorMenuOpen}
                title="Text Color"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
                }}
                onClick={() => {
                  setColorMenuOpen((prev) => !prev);
                  setHighlightMenuOpen(false);
                }}
                className={`${toolbarBtnClass(colorMenuOpen)} gap-1 disabled:opacity-45`}
              >
                <Palette className="h-3.5 w-3.5" />
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full border border-slate-300"
                  style={{ backgroundColor: selectedTextColor }}
                />
              </button>

              {colorMenuOpen && (
                <div
                  role="menu"
                  aria-label="Text color swatches"
                  className="absolute left-0 top-10 z-30 w-52 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg"
                >
                  <p className="mb-2 text-[11px] font-semibold text-slate-600">
                    Text Color
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {TEXT_COLORS.map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        aria-label={`Color ${swatch.label}`}
                        title={swatch.label}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyTextColor(swatch.hex)}
                        className="h-6 w-6 cursor-pointer rounded-md border border-slate-200 transition hover:scale-110"
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-700">
                      <span>Custom:</span>
                      <input
                        type="color"
                        aria-label="Custom text color picker"
                        value={selectedTextColor}
                        onChange={(e) => applyTextColor(e.target.value)}
                        className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                      />
                    </label>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyTextColor('#0F172A')}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Highlight Color Picker */}
            <div className="relative">
              <button
                type="button"
                disabled={mode !== 'visual'}
                aria-label="Highlight color"
                aria-expanded={highlightMenuOpen}
                title="Highlight Background"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
                }}
                onClick={() => {
                  setHighlightMenuOpen((prev) => !prev);
                  setColorMenuOpen(false);
                }}
                className={`${toolbarBtnClass(highlightMenuOpen)} disabled:opacity-45`}
              >
                <Highlighter className="h-3.5 w-3.5" />
              </button>

              {highlightMenuOpen && (
                <div
                  role="menu"
                  aria-label="Highlight color swatches"
                  className="absolute left-0 top-10 z-30 w-44 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg"
                >
                  <p className="mb-2 text-[11px] font-semibold text-slate-600">
                    Highlight
                  </p>
                  <div className="flex items-center gap-1.5">
                    {HIGHLIGHT_COLORS.map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        aria-label={swatch.label}
                        title={swatch.label}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyHighlightColor(swatch.hex)}
                        className="h-6 w-6 cursor-pointer rounded-md border border-slate-200 transition hover:scale-110"
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyHighlightColor('transparent')}
                      className="ml-auto text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>

            <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />

            {/* Alignment */}
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Align left"
              title="Align Left"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('justifyLeft')}
              className={`${toolbarBtnClass(false)} disabled:opacity-45`}
            >
              <AlignLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Align center"
              title="Align Center"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('justifyCenter')}
              className={`${toolbarBtnClass(false)} disabled:opacity-45`}
            >
              <AlignCenter className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Align right"
              title="Align Right"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('justifyRight')}
              className={`${toolbarBtnClass(false)} disabled:opacity-45`}
            >
              <AlignRight className="h-3.5 w-3.5" />
            </button>

            <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />

            {/* Lists, Quote, Link, Divider, Clear */}
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Bulleted list"
              title="Bulleted List"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('insertUnorderedList')}
              className={`${toolbarBtnClass(activeFormats.unorderedList)} disabled:opacity-45`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Numbered list"
              title="Numbered List"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('insertOrderedList')}
              className={`${toolbarBtnClass(activeFormats.orderedList)} disabled:opacity-45`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Blockquote"
              title="Quote Block"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyBlockFormat(activeBlock === 'blockquote' ? 'p' : 'blockquote')}
              className={`${toolbarBtnClass(activeBlock === 'blockquote')} disabled:opacity-45`}
            >
              <Quote className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Insert horizontal divider"
              title="Divider Line"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('insertHorizontalRule')}
              className={`${toolbarBtnClass(false)} disabled:opacity-45`}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Insert link"
              aria-expanded={linkBarOpen}
              title="Insert Link"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
              }}
              onClick={() => {
                setLinkBarOpen((prev) => !prev);
                setLinkError(null);
                setColorMenuOpen(false);
                setHighlightMenuOpen(false);
              }}
              className={`${toolbarBtnClass(linkBarOpen)} disabled:opacity-45`}
            >
              <Link2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={mode !== 'visual'}
              aria-label="Clear formatting"
              title="Clear Formatting"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('removeFormat')}
              className={`${toolbarBtnClass(false)} disabled:opacity-45`}
            >
              <RemoveFormatting className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Visual / HTML Source Switcher */}
          <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => switchMode('visual')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                mode === 'visual'
                  ? 'bg-[#4E6BFF] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="h-3 w-3 shrink-0" />
              <span>Visual</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('html')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                mode === 'html'
                  ? 'bg-[#4E6BFF] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="h-3 w-3 shrink-0" />
              <span>HTML</span>
            </button>
          </div>
        </div>

        {/* Inline Insert Link Bar */}
        {linkBarOpen && mode === 'visual' && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-blue-50/40 px-3 py-2">
            <input
              type="url"
              aria-label="Link URL"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setLinkError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleInsertLink(e);
                }
              }}
              placeholder="https://example.com/full-report"
              className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4E6BFF]"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => void handleInsertLink(e)}
              className="cursor-pointer rounded-lg bg-[#4E6BFF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3B55E6] whitespace-nowrap"
            >
              Apply Link
            </button>
            <button
              type="button"
              onClick={() => {
                setLinkBarOpen(false);
                setLinkError(null);
              }}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
            {linkError && (
              <span className="text-[11px] font-semibold text-rose-600">{linkError}</span>
            )}
          </div>
        )}

        {/* Editor Canvas */}
        {mode === 'visual' ? (
          <div className="relative">
            {isEmpty && (
              <p
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-3.5 text-sm text-slate-400"
              >
                {placeholder}
              </p>
            )}
            <div
              ref={editorRef}
              id={id}
              role="textbox"
              aria-multiline="true"
              aria-label="Article content rich text editor"
              contentEditable
              suppressContentEditableWarning
              onInput={emitEditorHtml}
              onBlur={emitEditorHtml}
              onPaste={handlePaste}
              onKeyUp={syncToolbarState}
              onMouseUp={syncToolbarState}
              className="min-h-[260px] max-h-[540px] overflow-y-auto px-4 py-3.5 text-sm leading-7 text-slate-900 outline-none [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:leading-snug [&_h2]:text-slate-950 [&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-slate-900 [&_h4]:mt-2.5 [&_h4]:mb-1 [&_h4]:text-base [&_h4]:font-bold [&_h4]:text-slate-800 [&_p]:my-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:my-2.5 [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3.5 [&_blockquote]:italic [&_blockquote]:text-slate-600 [&_a]:text-[#4E6BFF] [&_a]:underline [&_hr]:my-3 [&_hr]:border-slate-200"
            />
          </div>
        ) : (
          <textarea
            id={`${id}-html`}
            aria-label="Article HTML source"
            rows={12}
            value={value}
            onChange={(e) => {
              lastEmittedRef.current = e.target.value;
              onChange(e.target.value);
            }}
            placeholder="<h2>Headline</h2><p><strong>Bold lead</strong> article text...</p>"
            className="w-full bg-slate-950 px-4 py-3.5 font-mono text-xs leading-6 text-slate-100 outline-none"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] font-medium text-slate-500 tabular-nums">
          <span>
            {mode === 'visual' ? 'Visual editor' : 'HTML source mode'}
            <span aria-hidden="true"> · </span>
            Paste rich text safely
          </span>
          <span>
            {wordCount} words
            <span aria-hidden="true"> · </span>
            {charCount} chars
            {wordCount > 0 ? ` · ~${readingMinutes} min read` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
