import type { SupabaseClient } from "@supabase/supabase-js";
import { EXPENSE_CATEGORIES } from "@/lib/constants";

export interface ExpenseCategory {
  /** null when the step-12 SQL has not been run yet (built-in list) */
  id: string | null;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface ExpenseCategoryList {
  categories: ExpenseCategory[];
  /** false = table missing, showing the built-in six */
  managed: boolean;
}

const BUILT_IN: ExpenseCategory[] = EXPENSE_CATEGORIES.map((name, i) => ({ id: null, name, sortOrder: i + 1, active: true }));

/** Expense categories in display order (active and hidden). Falls back to the built-in list. */
export async function loadExpenseCategories(supabase: SupabaseClient): Promise<ExpenseCategoryList> {
  const { data, error } = await supabase
    .from("expense_categories")
    .select("id, name, sort_order, active")
    .order("sort_order")
    .order("name");
  if (error || !data) return { categories: BUILT_IN, managed: false };
  return {
    managed: true,
    categories: data.map((c) => ({
      id: c.id as string,
      name: c.name as string,
      sortOrder: Number(c.sort_order) || 0,
      active: c.active !== false,
    })),
  };
}

/** Names offered in the expense form: active categories, plus the current value if it was hidden. */
export function activeCategoryNames(list: ExpenseCategory[]): string[] {
  return list.filter((c) => c.active).map((c) => c.name);
}
