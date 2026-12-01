import { Shell } from "@/components/Shell";
import { OrderStatusView } from "@/components/OrderStatusView";

/** Kept so earlier links keep working. It is the same verified status view as /success/. */
export default function Page() {
  return (
    <Shell>
      <OrderStatusView />
    </Shell>
  );
}