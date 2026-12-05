import { PageHeader } from '@/shared/components/ui/PageHeader';
import ResearchPanel from '../components/ResearchPanel';
import CompletionReview from '../components/CompletionReview';
export default function AdminResearch() {
  return <div><PageHeader title="Transportation Data Review" subtitle="Review researched terminals, routes, maps and missing fares in one place."/><CompletionReview/><details className="mt-8"><summary className="cursor-pointer text-lg font-bold">Advanced sources and official fare matrices</summary><div className="mt-4"><ResearchPanel/></div></details></div>;
}
