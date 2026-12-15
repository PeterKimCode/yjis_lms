import "server-only"

import { type Prisma, UserRole } from "@prisma/client"

import { getPrismaClient } from "@/lib/prisma"
import {
  canViewClassSection,
  requireAnyRole,
} from "@/modules/auth/permissions"
import { resolvePolicies } from "@/modules/policies/resolve"
import { dailyStatuses } from "@/modules/attendance/school-rules"

export async function getInstructorClasses() {
  const user = await requireAnyRole([UserRole.INSTRUCTOR, UserRole.HOMEROOM_TEACHER])
  const prisma = getPrismaClient()
  const homeroomTeacher = user.roleAssignments.some(({ role }) => role === UserRole.HOMEROOM_TEACHER)
  const awaitingScore = { submittedAt: { not: null }, score: null }
  const awaitingGrade = { submittedAt: { not: null }, gradedAt: null }

  const classSections = await prisma.classSection.findMany({
    where: {
      OR: [
        {
          instructors: {
            some: {
              instructorId: user.id,
            },
          },
        },
        ...(homeroomTeacher ? [{ homeroom: { teacherId: user.id } }] : []),
      ],
    },
    include: {
      academicYear: { select: { name: true } },
      campus: { select: { name: true } },
      organization: { select: { name: true } },
      course: { select: { title: true } },
      term: { select: { name: true } },
      assignments: {
        where: { submissions: { some: awaitingScore } },
        select: { _count: { select: { submissions: { where: awaitingScore } } } },
      },
      quizzes: {
        where: { archivedAt: null, attempts: { some: awaitingGrade } },
        select: { _count: { select: { attempts: { where: awaitingGrade } } } },
      },
      _count: {
        select: {
          enrollments: { where: { status: "ENROLLED" } },
          lessons: true,
          assignments: true,
          quizzes: {where:{archivedAt:null}},
        },
      },
    },
    orderBy: { name: "asc" },
  })

  return { user, classSections }
}

export async function getStudentClasses() {
  const user = await requireAnyRole([UserRole.STUDENT])
  const prisma = getPrismaClient()

  const enrollments = await prisma.enrollment.findMany({
    where: {
      studentId: user.id,
      status: { in: ["ENROLLED", "COMPLETED"] },
    },
    include: {
      classSection: {
        include: {
          campus: true,
          course: true,
          term: true,
          academicYear: { select: { name: true } },
          organization: { select: { name: true, timezone: true } },
          lessons: {
            where: { isPublished: true },
            orderBy: [{ week: { sort: "asc", nulls: "last" } }, { sequence: "asc" }, { id: "asc" }],
            select: {
              id: true, title: true, durationSeconds: true, availableFrom: true, availableUntil: true,
              videoProgress: {
                where: { studentId: user.id, materialId: null },
                orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
                take: 1,
                select: {
                  completed: true, percentComplete: true, lastPositionSeconds: true,
                  lastWatchedAt: true, durationSeconds: true, updatedAt: true,
                },
              },
            },
          },
          instructors: {
            include: {
              instructor: { select: { name: true, email: true } },
            },
            orderBy: [
              { isPrimary: "desc" },
              { instructor: { name: "asc" } },
            ],
          },
          finalGrades: {
            where: {
              studentId: user.id,
              status: { in: ["PUBLISHED", "FINALIZED"] },
            },
            select: {
              id: true,
              termId: true,
            },
          },
          _count: {
            select: {
              lessons: { where: { isPublished: true } },
              assignments: true,
              quizzes: { where: { archivedAt: null, isPublished: true } },
            },
          },
        },
      },
    },
    orderBy: { enrolledAt: "desc" },
  })

  return { user, enrollments }
}

// Parent links must use the same enrollment states as canViewClassSection.
const familyEnrollment = { status: { in: ["ENROLLED", "COMPLETED"] } } satisfies Prisma.EnrollmentWhereInput

export async function getParentStudents() {
  const user = await requireAnyRole([UserRole.PARENT])
  const relations = await getPrismaClient().parentStudentRelation.findMany({
    where: { parentId: user.id },
    select: {
      id: true, studentId: true, relation: true, isPrimary: true,
      student: {
        select: {
          id: true, name: true,
          studentProfile: { select: {
            campus: { select: { name: true } },
            currentGradeLevel: { select: { name: true } },
          } },
          _count: { select: { enrollments: { where: familyEnrollment } } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  })

  return { user, relations }
}

export async function getClassSectionDetail(
  userId: string,
  classSectionId: string,
  options: { publishedLessonsOnly?: boolean } = {}
) {
  if (!(await canViewClassSection(userId, classSectionId))) {
    return null
  }

  return getPrismaClient().classSection.findUnique({
    where: { id: classSectionId },
    include: {
      organization: {select:{timezone:true}},
      campus: true,
      course: true,
      term: true,
      instructors: {
        include: {
          instructor: true,
        },
      },
      lessons: {
        where: options.publishedLessonsOnly ? { isPublished: true } : undefined,
        orderBy: [{ week: { sort: "asc", nulls: "last" } }, { sequence: "asc" }, { id: "asc" }],
        include: {
          materials: true,
          videoFileAsset: true,
          videoProgress: {
            where: options.publishedLessonsOnly ? { studentId: userId } : undefined,
            include: {
              student: true,
            },
          },
        },
      },
      enrollments: {
        where: options.publishedLessonsOnly ? { studentId: userId } : undefined,
        include: {
          student: true,
        },
        orderBy: { enrolledAt: "asc" },
      },
      sessions: {
        orderBy: { startsAt: "asc" },
        include: {
          attendanceSession: true,
        },
      },
      attendanceSessions: {
        orderBy: { takenAt: "desc" },
        include: {
          classSession: true,
          records: {
            where: options.publishedLessonsOnly ? { studentId: userId } : undefined,
            include: {
              student: true,
            },
            orderBy: {
              student: {
                name: "asc",
              },
            },
          },
        },
      },
      assignments: {
        orderBy: { dueAt: "asc" },
        include: {
          attachments: {
            include: { fileAsset: true },
            orderBy: { createdAt: "desc" },
          },
          submissions: {
            where: options.publishedLessonsOnly ? { studentId: userId } : undefined,
            include: {
              student: true,
              attachments: {
                orderBy: { createdAt: "desc" },
              },
            },
            orderBy: { submittedAt: "desc" },
          },
        },
      },
      quizzes: {
        where: { archivedAt: null, ...(options.publishedLessonsOnly ? { isPublished: true } : {}) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          attachments: {
            include: { fileAsset: true },
            orderBy: { createdAt: "desc" },
          },
          questions: {
            include: { options: { orderBy: { sequence: "asc" } } },
            orderBy: { sequence: "asc" },
          },
          responseDrafts: options.publishedLessonsOnly ? {
            where: { studentId: userId },
            select: { attemptNumber: true, revision: true, answers: true, updatedAt: true },
          } : false,
          attempts: {
            where: options.publishedLessonsOnly ? { studentId: userId } : undefined,
            include: {
              student: true,
              answers: { include: { question: true, selectedOption: true } },
            },
            orderBy: options.publishedLessonsOnly ? { attemptNumber: "desc" } : { createdAt: "desc" },
          },
        },
      },
      exams: {
        orderBy: { startsAt: "asc" },
        include: {
          attachments: {
            include: { fileAsset: true },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      gradingConfig: true,
      gradeCategories: {
        orderBy: { sequence: "asc" },
      },
      gradeItems: {
        orderBy: { createdAt: "desc" },
        include: {
          category: true,
          scores: {
            where: options.publishedLessonsOnly ? { studentId: userId } : undefined,
            include: {
              student: true,
            },
          },
        },
      },
      finalGrades: {
        where: options.publishedLessonsOnly
          ? {
              status: {
                in: ["PUBLISHED", "FINALIZED"],
              },
              studentId: userId,
            }
          : undefined,
        include: {
          student: true,
        },
      },
      boards: {
        where: options.publishedLessonsOnly ? { isActive: true } : undefined,
        orderBy: { name: "asc" },
        include: {
          _count: { select: { posts: true } },
        },
      },
      _count: {
        select: {
          enrollments: true,
        },
      },
    },
  })
}

export async function getAttendancePolicyForOrganization(organizationId: string) {
  const policies = await resolvePolicies({ organizationId })
  return policies.attendance
}

export async function getAttendancePolicyForClassSection(input: {
  organizationId: string
  campusId?: string | null
  classSectionId: string
}) {
  const policies = await resolvePolicies(input)
  return policies.attendance
}

export async function getPublishedLessonForStudent({
  studentId,
  classSectionId,
  lessonId,
}: {
  studentId: string
  classSectionId: string
  lessonId: string
}) {
  if (!(await canViewClassSection(studentId, classSectionId))) {
    return null
  }

  return getPrismaClient().lesson.findFirst({
    where: {
      id: lessonId,
      classSectionId,
      isPublished: true,
    },
    include: {
      classSection: {
        include: {
          campus: true,
          course: true,
          term: true,
          instructors: {
            include: {
              instructor: true,
            },
            orderBy: [
              { isPrimary: "desc" },
              { instructor: { name: "asc" } },
            ],
          },
        },
      },
      videoFileAsset: true,
      videoProgress: {
        where: {
          studentId,
        },
        take: 1,
      },
    },
  })
}

export async function getVideoFileOptionsForClassSection({
  classSectionId,
  organizationId,
  campusId,
}: {
  classSectionId: string
  organizationId: string
  campusId: string | null
}) {
  const files = await getPrismaClient().fileAsset.findMany({
    where: {
      organizationId,
      OR: [
        { classSectionId },
        { classSectionId: null, campusId },
        { classSectionId: null, campusId: null },
      ],
      AND: [
        {
          OR: [
            { contentType: { startsWith: "video/" } },
            { originalName: { endsWith: ".mp4", mode: "insensitive" } },
            { originalName: { endsWith: ".webm", mode: "insensitive" } },
            { originalName: { endsWith: ".mov", mode: "insensitive" } },
            { originalName: { endsWith: ".m4v", mode: "insensitive" } },
          ],
        },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      originalName: true,
      byteSize: true,
    },
  })

  return files.map((file) => ({
    id: file.id,
    label: `${file.originalName}${file.byteSize ? ` (${formatBytes(file.byteSize)})` : ""}`,
  }))
}

export async function getLessonFileOptionsForClassSection({
  classSectionId,
  organizationId,
  campusId,
}: {
  classSectionId: string
  organizationId: string
  campusId: string | null
}) {
  const files = await getPrismaClient().fileAsset.findMany({
    where: {
      organizationId,
      OR: [
        { classSectionId },
        { classSectionId: null, campusId },
        { classSectionId: null, campusId: null },
      ],
      NOT: {
        OR: [
          { contentType: { startsWith: "video/" } },
          { originalName: { endsWith: ".mp4", mode: "insensitive" } },
          { originalName: { endsWith: ".webm", mode: "insensitive" } },
          { originalName: { endsWith: ".mov", mode: "insensitive" } },
          { originalName: { endsWith: ".m4v", mode: "insensitive" } },
        ],
      },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      originalName: true,
      byteSize: true,
    },
  })

  return files.map((file) => ({
    id: file.id,
    label: `${file.originalName}${file.byteSize ? ` (${formatBytes(file.byteSize)})` : ""}`,
  }))
}

export async function getParentStudentDetail(parentId: string, studentId: string) {
  return getPrismaClient().user.findFirst({
    where: { id: studentId, studentParentRelations: { some: { parentId } } },
    select: {
      id: true, name: true, organizationId: true,
      organization: {
        select: {
          timezone: true,
          isActive: true,
          schoolAttendanceSchedules: true,
          schoolAttendanceRecords: {
            where: { studentId, status: { in: [...dailyStatuses] } },
            select: { id: true, schoolDate: true, status: true, checkedInAt: true },
            orderBy: { schoolDate: "desc" },
            take: 11,
          },
        },
      },
      studentProfile: {
        select: {
          organizationId: true, campusId: true,
          campus: { select: { organizationId: true, isActive: true } },
        },
      },
      enrollments: {
        where: familyEnrollment,
        select: {
          id: true, studentId: true, classSectionId: true, status: true,
          classSection: {
            select: {
              id: true, name: true, organizationId: true, campusId: true,
              organization: { select: { timezone: true } },
              campus: { select: { name: true } },
              course: { select: { title: true } },
              term: { select: { name: true } },
              instructors: {
                where: { instructor: { isActive: true } },
                orderBy: [{ isPrimary: "desc" }, { instructorId: "asc" }],
                select: { instructor: { select: { id: true, name: true } } },
              },
              _count: { select: { lessons: { where: { isPublished: true } } } },
              lessons: {
                where: { isPublished: true, videoProgress: { some: { studentId, completed: true } } },
                select: { id: true },
              },
              finalGrades: {
                where: { studentId, status: { in: ["PUBLISHED", "FINALIZED"] } },
                select: {
                  status: true, percentage: true, numericScore: true,
                  letterGrade: true, gradePoint: true, creditsEarned: true,
                },
              },
              assignments: {
                select: {
                  id: true, title: true, dueAt: true, pointsPossible: true,
                  submissions: {
                    where: { studentId },
                    select: {
                      score: true, submittedAt: true,
                      attachments: {
                        select: { id: true, originalName: true },
                        orderBy: { createdAt: "desc" },
                      },
                    },
                  },
                },
                orderBy: { dueAt: "asc" },
              },
              quizzes: {
                where: { isPublished: true, archivedAt: null },
                select: {
                  id: true, title: true, createdAt: true, opensAt: true, closesAt: true,
                  maxAttempts: true, pointsPossible: true, isPublished: true, showResultsToStudents: true,
                  questions: { select: { points: true } },
                  attempts: {
                    where: { studentId },
                    select: {
                      submittedAt: true, score: true,
                      answers: { select: { score: true, question: { select: { type: true } } } },
                    },
                    orderBy: { attemptNumber: "desc" },
                    take: 1,
                  },
                },
              },
              boards: {
                where: { isActive: true },
                select: { id: true, name: true },
                orderBy: { name: "asc" },
              },
            },
          },
        },
        orderBy: [{ status: "asc" }, { enrolledAt: "desc" }],
      },
      attendanceRecords: {
        where: { attendanceSession: { classSection: { enrollments: { some: { studentId, ...familyEnrollment } } } } },
        select: {
          id: true, status: true,
          attendanceSession: {
            select: {
              classSectionId: true, takenAt: true,
              organization: { select: { timezone: true } },
              classSection: {
                select: {
                  name: true,
                  campus: { select: { name: true } },
                  term: { select: { name: true } },
                },
              },
            },
          },
        },
        orderBy: { attendanceSession: { takenAt: "desc" } },
        take: 10,
      },
    },
  })
}

export function formatDate(value: Date | null | undefined) {
  if (!value) return "-"
  return value.toISOString().slice(0, 10)
}

export function formatDateTime(value: Date | null | undefined) {
  if (!value) return "-"
  return value.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

function formatBytes(value: bigint) {
  const bytes = Number(value)

  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  }

  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }

  return `${bytes} B`
}
