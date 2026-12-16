CREATE TYPE "FaqPublishStatus" AS ENUM ('draft', 'approved', 'published', 'archived');

CREATE TABLE "faq_categories" (
    "id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "title_en" TEXT NOT NULL,
    "title_or" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "faq_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "faq_entries" (
    "id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "question_en" TEXT NOT NULL,
    "question_or" TEXT NOT NULL,
    "list_title_en" TEXT NOT NULL,
    "list_title_or" TEXT NOT NULL,
    "answer_en" TEXT,
    "answer_or" TEXT,
    "aliases" JSONB NOT NULL DEFAULT '[]',
    "keywords" JSONB NOT NULL DEFAULT '[]',
    "auth_required" BOOLEAN NOT NULL DEFAULT false,
    "related_workflow" TEXT,
    "status" "FaqPublishStatus" NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "faq_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "faq_entries_category_id_sort_order_idx" ON "faq_entries"("category_id", "sort_order");
CREATE INDEX "faq_entries_status_active_idx" ON "faq_entries"("status", "active");
ALTER TABLE "faq_entries" ADD CONSTRAINT "faq_entries_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "faq_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "faq_ask_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "faq_id" TEXT,
    "matched" BOOLEAN NOT NULL DEFAULT false,
    "language" "Language" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "faq_ask_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "faq_ask_logs_created_at_idx" ON "faq_ask_logs"("created_at");
