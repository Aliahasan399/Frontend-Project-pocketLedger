import type { CategoryType } from "@/types/domain";

export interface DefaultCategorySeed {
  id: string;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
}

/**
 * Mid-tone palette chosen to hold contrast on both light and dark surfaces.
 * Category colours are decorative markers; names and icons always carry meaning too.
 */
export const CATEGORY_PALETTE = [
  "#2F855A",
  "#C27A1A",
  "#2B6CB0",
  "#C05621",
  "#7C5CBF",
  "#0E8A8A",
  "#B83280",
  "#4A6FA5",
  "#8A6D3B",
  "#5B7F3A",
  "#B4543C",
  "#5C6B7A",
] as const;

export const ACCOUNT_PALETTE = [
  "#2F6F5E",
  "#2B6CB0",
  "#C27A1A",
  "#7C5CBF",
  "#B4543C",
  "#4A6FA5",
  "#5C6B7A",
  "#0E8A8A",
] as const;

export const GOAL_PALETTE = [
  "#2F6F5E",
  "#2B6CB0",
  "#C27A1A",
  "#7C5CBF",
  "#B4543C",
  "#0E8A8A",
] as const;

export const DEFAULT_CATEGORIES: DefaultCategorySeed[] = [
  // Expenses
  { id: "cat-food-dining", name: "Food & Dining", type: "expense", color: "#C27A1A", icon: "utensils" },
  { id: "cat-groceries", name: "Groceries", type: "expense", color: "#5B7F3A", icon: "shopping-cart" },
  { id: "cat-transportation", name: "Transportation", type: "expense", color: "#2B6CB0", icon: "bus-front" },
  { id: "cat-housing", name: "Housing", type: "expense", color: "#8A6D3B", icon: "house" },
  { id: "cat-utilities", name: "Utilities", type: "expense", color: "#0E8A8A", icon: "zap" },
  { id: "cat-healthcare", name: "Healthcare", type: "expense", color: "#B4543C", icon: "heart-pulse" },
  { id: "cat-education", name: "Education", type: "expense", color: "#4A6FA5", icon: "graduation-cap" },
  { id: "cat-shopping", name: "Shopping", type: "expense", color: "#B83280", icon: "shopping-bag" },
  { id: "cat-entertainment", name: "Entertainment", type: "expense", color: "#7C5CBF", icon: "film" },
  { id: "cat-personal-care", name: "Personal Care", type: "expense", color: "#C05621", icon: "sparkles" },
  { id: "cat-travel", name: "Travel", type: "expense", color: "#2F855A", icon: "plane" },
  { id: "cat-subscriptions", name: "Subscriptions", type: "expense", color: "#5C6B7A", icon: "repeat" },
  { id: "cat-family", name: "Family", type: "expense", color: "#B4543C", icon: "users" },
  { id: "cat-other-expense", name: "Other", type: "expense", color: "#5C6B7A", icon: "circle-ellipsis" },
  // Income
  { id: "cat-salary", name: "Salary", type: "income", color: "#2F855A", icon: "briefcase" },
  { id: "cat-freelance", name: "Freelance", type: "income", color: "#2B6CB0", icon: "laptop" },
  { id: "cat-business", name: "Business", type: "income", color: "#C27A1A", icon: "store" },
  { id: "cat-investments", name: "Investments", type: "income", color: "#0E8A8A", icon: "trending-up" },
  { id: "cat-gifts", name: "Gifts", type: "income", color: "#B83280", icon: "gift" },
  { id: "cat-other-income", name: "Other Income", type: "income", color: "#5C6B7A", icon: "circle-ellipsis" },
];

export const DEFAULT_CATEGORY_BY_ID = new Map(DEFAULT_CATEGORIES.map((category) => [category.id, category]));
