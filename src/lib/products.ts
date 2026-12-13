export type Category = "Groceries" | "Home" | "Electronics" | "Clothing" | "Health";

export const CATEGORIES: Category[] = ["Groceries", "Home", "Electronics", "Clothing", "Health"];

export type Product = {
  id: string;
  name: string;
  price: number;
  category: Category;
  emoji: string;
  description: string;
};

/** Starting catalog. The live catalog is kept in localStorage and edited from /admin. */
export const DEFAULT_PRODUCTS: Product[] = [
  { id: "coffee", name: "Ground Coffee 500g", price: 12.5, category: "Groceries", emoji: "☕", description: "Medium roast, everyday blend." },
  { id: "rice", name: "Basmati Rice 5kg", price: 18, category: "Groceries", emoji: "🍚", description: "Long grain, aged basmati." },
  { id: "olive-oil", name: "Olive Oil 1L", price: 14.75, category: "Groceries", emoji: "🫒", description: "Extra virgin, cold pressed." },
  { id: "dates", name: "Medjool Dates 1kg", price: 22, category: "Groceries", emoji: "🌴", description: "Soft and naturally sweet." },
  { id: "towels", name: "Bath Towel Set", price: 34.99, category: "Home", emoji: "🛁", description: "Four cotton towels." },
  { id: "lamp", name: "Desk Lamp", price: 45, category: "Home", emoji: "💡", description: "LED with three brightness levels." },
  { id: "plant", name: "Potted Plant", price: 19.5, category: "Home", emoji: "🪴", description: "Low-maintenance pothos." },
  { id: "earbuds", name: "Wireless Earbuds", price: 79, category: "Electronics", emoji: "🎧", description: "24-hour battery with case." },
  { id: "charger", name: "Fast Charger 30W", price: 25, category: "Electronics", emoji: "🔌", description: "USB-C, folding plug." },
  { id: "keyboard", name: "Mechanical Keyboard", price: 129, category: "Electronics", emoji: "⌨️", description: "Quiet switches, backlit." },
  { id: "tshirt", name: "Cotton T-Shirt", price: 15, category: "Clothing", emoji: "👕", description: "Soft, relaxed fit." },
  { id: "sneakers", name: "Running Sneakers", price: 89.99, category: "Clothing", emoji: "👟", description: "Lightweight and breathable." },
  { id: "jacket", name: "Rain Jacket", price: 65, category: "Clothing", emoji: "🧥", description: "Water-resistant shell." },
  { id: "vitamins", name: "Multivitamins", price: 16.25, category: "Health", emoji: "💊", description: "90-day supply." },
  { id: "yoga-mat", name: "Yoga Mat", price: 29, category: "Health", emoji: "🧘", description: "Non-slip, 6mm thick." },
  { id: "bottle", name: "Water Bottle", price: 21, category: "Health", emoji: "🧴", description: "Insulated, 750ml." },
];

const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function money(n: number): string {
  return formatter.format(n);
}
