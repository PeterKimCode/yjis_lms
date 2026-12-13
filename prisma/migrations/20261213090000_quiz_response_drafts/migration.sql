CREATE TABLE "QuizResponseDraft" (
    "quizId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "revision" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "QuizResponseDraft_pkey" PRIMARY KEY ("quizId", "studentId"),
    CONSTRAINT "QuizResponseDraft_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuizResponseDraft_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "QuizResponseDraft_studentId_idx" ON "QuizResponseDraft"("studentId");
