import { FamilyDashboard } from "./family-dashboard"

export const metadata = { title: "Family overview" }

export default async function ParentPage({
  searchParams,
}: {
  searchParams: Promise<{ student?: string; classId?: string }>
}) {
  const { student, classId } = await searchParams
  return <FamilyDashboard studentId={student} classId={classId} />
}
