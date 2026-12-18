export type { CurrencyCode, DateFormatPreference, NumberFormatPreference, ThemePreference } from "@/types/domain";

export interface LocaleOption {
  value: string;
  label: string;
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}
