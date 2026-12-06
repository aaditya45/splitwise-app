import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppText } from '@/components/ui';
import { Palette, Radius, Spacing, Typography } from '@/theme';

type MessageBlock =
  | { kind: 'paragraph'; content: string }
  | { kind: 'table'; headers: string[]; rows: string[][] };

function splitTableRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return null;
  return trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return Boolean(cells?.length && cells.every((cell) => /^:?-{3,}:?$/.test(cell)));
}

function parseMessageBlocks(content: string): MessageBlock[] {
  const lines = content.split(/\r?\n/);
  const blocks: MessageBlock[] = [];
  let paragraph: string[] = [];
  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ kind: 'paragraph', content: paragraph.join('\n') });
    paragraph = [];
  };

  for (let index = 0; index < lines.length;) {
    const headers = splitTableRow(lines[index]);
    const separator = lines[index + 1];
    const separatorCells = separator === undefined ? null : splitTableRow(separator);
    if (
      headers
      && separatorCells
      && headers.length === separatorCells.length
      && isTableSeparator(separator)
    ) {
      flushParagraph();
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length) {
        const row = splitTableRow(lines[index]);
        if (!row) break;
        rows.push(row);
        index += 1;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    if (lines[index].trim()) paragraph.push(lines[index]);
    else flushParagraph();
    index += 1;
  }
  flushParagraph();
  return blocks;
}

function renderInlineMarkdown(content: string): ReactNode[] {
  return content.split(/(\*\*[\s\S]+?\*\*)/g).flatMap((part, index) => {
    if (!part.startsWith('**') || !part.endsWith('**')) return [part];
    const inner = part.slice(2, -2);
    const leadingSpace = inner.match(/^\s*/)?.[0] ?? '';
    const trailingSpace = inner.match(/\s*$/)?.[0] ?? '';
    const boldContent = inner.slice(leadingSpace.length, inner.length - trailingSpace.length);
    if (!boldContent) return [part];
    return [
      leadingSpace,
      <Text key={`strong-${index}`} style={styles.bold}>{boldContent}</Text>,
      trailingSpace,
    ];
  });
}

function MarkdownTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const columnCount = Math.max(headers.length, ...rows.map((row) => row.length));
  const normalizedHeaders = Array.from({ length: columnCount }, (_, index) => headers[index] ?? '');
  const normalizedRows = rows.map((row) =>
    Array.from({ length: columnCount }, (_, index) => row[index] ?? ''),
  );
  const renderRow = (cells: string[], rowIndex: number, header = false) => (
    <View key={header ? 'header' : `row-${rowIndex}`} style={styles.tableRow}>
      {cells.map((cell, cellIndex) => (
        <View
          key={`cell-${cellIndex}`}
          style={[
            styles.tableCell,
            header ? styles.tableHeaderCell : styles.tableBodyCell,
            cellIndex < cells.length - 1 && styles.tableCellDivider,
          ]}
        >
          <AppText variant="caption" style={header ? styles.tableHeaderText : undefined}>
            {renderInlineMarkdown(cell)}
          </AppText>
        </View>
      ))}
    </View>
  );

  return (
    <ScrollView
      horizontal
      nestedScrollEnabled
      showsHorizontalScrollIndicator
      style={styles.tableScroll}
    >
      <View style={styles.table}>
        {renderRow(normalizedHeaders, -1, true)}
        {normalizedRows.map((row, index) => renderRow(row, index))}
      </View>
    </ScrollView>
  );
}

export function MarkdownMessage({ content }: { content: string }) {
  return (
    <View style={styles.content}>
      {parseMessageBlocks(content).map((block, index) => block.kind === 'table'
        ? <MarkdownTable key={`table-${index}`} headers={block.headers} rows={block.rows} />
        : (
          <AppText key={`paragraph-${index}`} variant="small" style={styles.paragraph}>
            {renderInlineMarkdown(block.content)}
          </AppText>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.two },
  paragraph: { lineHeight: Typography.lineHeight.small + 2 },
  bold: { fontWeight: Typography.weight.bold },
  tableScroll: { maxWidth: '100%' },
  table: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.border,
    borderRadius: Radius.medium,
  },
  tableRow: { flexDirection: 'row' },
  tableCell: {
    width: 132,
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.border,
  },
  tableCellDivider: { borderRightWidth: StyleSheet.hairlineWidth },
  tableHeaderCell: { backgroundColor: Palette.orangeTint },
  tableBodyCell: { backgroundColor: Palette.surface },
  tableHeaderText: { fontWeight: Typography.weight.semibold },
});
