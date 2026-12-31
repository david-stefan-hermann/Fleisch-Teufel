/** The widths of a card in `DashGrid`, in columns of 12; with less than 960 px for the grid at most two side by side. */
const SPAN = {
  2: 'col-span-4 @min-[60rem]:col-span-2',
  3: 'col-span-6 @min-[60rem]:col-span-3',
  4: 'col-span-6 @min-[60rem]:col-span-4',
  5: 'col-span-12 @min-[60rem]:col-span-5',
  6: 'col-span-12 @min-[60rem]:col-span-6',
  7: 'col-span-12 @min-[60rem]:col-span-7',
  8: 'col-span-12 @min-[60rem]:col-span-8',
  9: 'col-span-12 @min-[60rem]:col-span-9',
  12: 'col-span-12',
} as const;
export type Span = keyof typeof SPAN;
export const spanClass = (span: Span): string => SPAN[span];
