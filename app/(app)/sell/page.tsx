import { redirect } from "next/navigation";

export default function SellPage() {
  redirect("/inventory"); // selling now lives in the Inventory page as the Sell button
}
