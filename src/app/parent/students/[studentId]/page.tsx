import { FamilyDashboard } from "../../family-dashboard"

export const metadata = { title: "Family overview" }

export default async function ParentStudentDetailPage({
  params, searchParams,
}: {
  params: Promise<{ studentId: string }>
  searchParams: Promise<{ classId?: string }>
}) {
  const [{ studentId }, { classId }] = await Promise.all([params, searchParams])
  return <FamilyDashboard studentId={studentId} classId={classId} />
}
