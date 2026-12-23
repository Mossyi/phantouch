import React, { useEffect, useState } from 'react';

interface BaseDelimitedProps {
  values: readonly string[] | undefined;
  onChangeValues: (next: string[]) => void;
  splitRegex?: RegExp;
  joinSeparator?: string;
  maxItems?: number;
  maxItemLength?: number;
  dedupe?: boolean;
  trimItems?: boolean;
  transformItem?: (item: string) => string;
}

const parseDelimited = (
  raw: string,
  splitRegex: RegExp,
  maxItems: number,
  maxItemLength: number,
  dedupe: boolean,
  trimItems: boolean,
  transformItem?: (item: string) => string,
): string[] => {
  const mapped = raw
    .split(splitRegex)
    .map((s) => (trimItems ? s.trim() : s))
    .map((s) => (transformItem ? transformItem(s) : s))
    .map((s) => (maxItemLength > 0 ? s.slice(0, maxItemLength) : s))
    .filter((s) => s.length > 0);
  const finalList = dedupe ? [...new Set(mapped)] : mapped;
  return maxItems > 0 ? finalList.slice(0, maxItems) : finalList;
};

export interface DelimitedListInputProps
  extends BaseDelimitedProps,
    Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {}

/**
 * 聚焦态保留原始键入字符串（避免 `,` / `|` / 空格被实时 `.split().filter(Boolean)` 吞掉），
 * 变更时即时同步解析数组，失焦时回填规整格式。
 */
export const DelimitedListInput: React.FC<DelimitedListInputProps> = ({
  values,
  onChangeValues,
  splitRegex = /[,，\n]/,
  joinSeparator = ', ',
  maxItems = 40,
  maxItemLength = 120,
  dedupe = false,
  trimItems = true,
  transformItem,
  onFocus,
  onBlur,
  ...rest
}) => {
  const normalizedJoined = (values || []).join(joinSeparator);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(normalizedJoined);

  useEffect(() => {
    if (!focused) setDraft(normalizedJoined);
  }, [normalizedJoined, focused]);

  return (
    <input
      {...rest}
      value={focused ? draft : normalizedJoined}
      onFocus={(e) => {
        setFocused(true);
        setDraft(normalizedJoined);
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        onChangeValues(parseDelimited(raw, splitRegex, maxItems, maxItemLength, dedupe, trimItems, transformItem));
      }}
      onBlur={(e) => {
        const parsed = parseDelimited(draft, splitRegex, maxItems, maxItemLength, dedupe, trimItems, transformItem);
        onChangeValues(parsed);
        setDraft(parsed.join(joinSeparator));
        setFocused(false);
        onBlur?.(e);
      }}
    />
  );
};

export interface DelimitedListTextareaProps
  extends BaseDelimitedProps,
    Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {}

export const DelimitedListTextarea: React.FC<DelimitedListTextareaProps> = ({
  values,
  onChangeValues,
  splitRegex = /\r?\n/,
  joinSeparator = '\n',
  maxItems = 40,
  maxItemLength = 200,
  dedupe = false,
  trimItems = true,
  transformItem,
  onFocus,
  onBlur,
  ...rest
}) => {
  const normalizedJoined = (values || []).join(joinSeparator);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(normalizedJoined);

  useEffect(() => {
    if (!focused) setDraft(normalizedJoined);
  }, [normalizedJoined, focused]);

  return (
    <textarea
      {...rest}
      value={focused ? draft : normalizedJoined}
      onFocus={(e) => {
        setFocused(true);
        setDraft(normalizedJoined);
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        onChangeValues(parseDelimited(raw, splitRegex, maxItems, maxItemLength, dedupe, trimItems, transformItem));
      }}
      onBlur={(e) => {
        const parsed = parseDelimited(draft, splitRegex, maxItems, maxItemLength, dedupe, trimItems, transformItem);
        onChangeValues(parsed);
        setDraft(parsed.join(joinSeparator));
        setFocused(false);
        onBlur?.(e);
      }}
    />
  );
};
