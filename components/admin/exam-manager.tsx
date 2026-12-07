"use client";

import { CalendarPlus, Trash2, Pencil, Check, X } from "lucide-react";
import { FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createExam, deleteExam, updateExam } from "@/app/admin/exams/action";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  announceFieldErrors,
  FieldError,
  invalidFieldProps,
} from "@/components/admin/field-error";
import { toast } from "sonner";

type Exam = {
  id: number;
  title: string;
  exam_start: string;
  exam_end: string;
  created_at: string;
};

function formatExamRange(start: string, end: string) {
    const s = new Date(`${start}T00:00:00`);
    const e = new Date(`${end}T00:00:00`);
    const fmt = new Intl.DateTimeFormat("en-US", { month: "long", day: "2-digit", year: "numeric" });
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return start;
    return `${fmt.format(s)} – ${fmt.format(e)}`;
  }

export function ExamManager({ exams }: { exams: Exam[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [createTitle, setCreateTitle] = useState("");
  const [createStart, setCreateStart] = useState("");
  const [createEnd, setCreateEnd] = useState("");
  
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [createErrors, setCreateErrors] = useState<{
    title?: string;
    start?: string;
    end?: string;
  }>({});
  const [editErrors, setEditErrors] = useState<{
    title?: string;
    start?: string;
    end?: string;
  }>({});

  function examFieldErrors(title: string, start: string, end: string) {
    return {
      title: title.trim() ? undefined : "Title is required.",
      start: start ? undefined : "Exam start is required.",
      end: end ? undefined : "Exam end is required.",
    };
  }

  const resetCreateForm = () => {
    setCreateTitle("");
    setCreateStart("");
    setCreateEnd("");
    setCreateErrors({});
    setShowCreateForm(false);
  };

  const startEditing = (exam: Exam) => {
    setEditingId(exam.id);
    setEditTitle(exam.title);
    setEditStart(exam.exam_start);
    setEditEnd(exam.exam_end);
    setEditErrors({});
  };
  
  const cancelEditing = () => {
    setEditingId(null);
    setEditTitle("");
    setEditStart("");
    setEditEnd("");
    setEditErrors({});
  };
  
  const handleUpdateExam = () => {
    if (!editingId) return;

    const nextErrors = examFieldErrors(editTitle, editStart, editEnd);
    setEditErrors(nextErrors);
    if (
      announceFieldErrors([
        { id: "edit-exam-title", message: nextErrors.title },
        { id: "edit-exam-start", message: nextErrors.start },
        { id: "edit-exam-end", message: nextErrors.end },
      ])
    ) {
      return;
    }
  
    startTransition(async () => {
      try {
        await updateExam(editingId, editTitle.trim(), editStart, editEnd);
        cancelEditing();
        toast.success("Exam updated successfully.");
        router.refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to update exam.",
        );
      }
    });
  };

  const handleCreateExam = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors = examFieldErrors(createTitle, createStart, createEnd);
    setCreateErrors(nextErrors);
    if (
      announceFieldErrors([
        { id: "exam-title", message: nextErrors.title },
        { id: "exam-start", message: nextErrors.start },
        { id: "exam-end", message: nextErrors.end },
      ])
    ) {
      return;
    }

    startTransition(async () => {
      try {
        await createExam(createTitle.trim(), createStart, createEnd);
        resetCreateForm();
        toast.success("Exam created successfully.");
        router.refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to create exam.",
        );
      }
    });
  };

  const handleDeleteExam = (examId: number) => {
    setDeletingId(examId);

    startTransition(async () => {
      try {
        await deleteExam(examId);
        toast.success("Exam deleted successfully.");
        router.refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to delete exam.",
        );
      } finally {
        setDeletingId(null);
      }
    });
  };

  return (
    <div className="space-y-4">
      {showCreateForm ? (
        <Card className="rounded-none">
          <CardHeader>
            <CardTitle>New exam</CardTitle>
            <CardDescription>
              Students will see a reminder as this date approaches.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form noValidate onSubmit={handleCreateExam} className="space-y-4">
              <div className="grid items-start gap-4 lg:grid-cols-[16rem_11rem_11rem]">
                <div className="grid gap-2">
                  <Label htmlFor="exam-title">Title</Label>
                  <Input
                    id="exam-title"
                    value={createTitle}
                    placeholder="e.g. Exam 1"
                    disabled={isPending}
                    {...invalidFieldProps("exam-title-error", createErrors.title)}
                    onChange={(e) => {
                      setCreateErrors((current) => ({ ...current, title: undefined }));
                      setCreateTitle(e.target.value);
                    }}
                  />
                  <FieldError id="exam-title-error" message={createErrors.title} />
                </div>
            <div className="grid gap-2">
                <Label htmlFor="exam-start">Exam start</Label>
                <Input
                    id="exam-start"
                    type="date"
                    value={createStart}
                    disabled={isPending}
                    {...invalidFieldProps("exam-start-error", createErrors.start)}
                    onChange={(e) => {
                      setCreateErrors((current) => ({ ...current, start: undefined }));
                      setCreateStart(e.target.value);
                    }}
                />
                <FieldError id="exam-start-error" message={createErrors.start} />
                </div>
                    <div className="grid gap-2">
                    <Label htmlFor="exam-end">Exam end</Label>
                    <Input
                        id="exam-end"
                        type="date"
                        value={createEnd}
                        disabled={isPending}
                        {...invalidFieldProps("exam-end-error", createErrors.end)}
                        onChange={(e) => {
                          setCreateErrors((current) => ({ ...current, end: undefined }));
                          setCreateEnd(e.target.value);
                        }}
                    />
                    <FieldError id="exam-end-error" message={createErrors.end} />
                    </div>
                </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={isPending}>
                  {isPending ? "Creating..." : "Create exam"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={resetCreateForm}
                  disabled={isPending}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Button
          variant="outline"
          onClick={() => {
            setShowCreateForm(true);
          }}
        >
          <CalendarPlus className="size-4" />
          Add exam
        </Button>
      )}

      <div className="border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/100">
              <TableHead className="px-4">Title</TableHead>
              <TableHead className="px-4">Exam date</TableHead>
              <TableHead className="px-4 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {exams.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="px-4 py-12 text-center text-muted-foreground"
                >
                  No exams scheduled yet.
                </TableCell>
              </TableRow>
            ) : (
              exams.map((exam) => {
                const isDeleting = deletingId === exam.id;
                const isEditing = editingId === exam.id;

                if (isEditing) {
                    return (
                      <TableRow key={exam.id} className="bg-muted/40">
                        <TableCell className="px-4">
                          <div className="grid gap-1">
                          <Input
                            id="edit-exam-title"
                            aria-label="Exam title"
                            value={editTitle}
                            className="h-7 text-sm"
                            disabled={isPending}
                            autoFocus
                            {...invalidFieldProps("edit-exam-title-error", editErrors.title)}
                            onChange={(e) => {
                              setEditErrors((current) => ({ ...current, title: undefined }));
                              setEditTitle(e.target.value);
                            }}
                          />
                          <FieldError id="edit-exam-title-error" message={editErrors.title} />
                          </div>
                        </TableCell>
                        <TableCell className="px-4">
                          <div className="flex gap-2">
                            <div className="grid gap-1">
                            <Input
                              id="edit-exam-start"
                              aria-label="Exam start date"
                              type="date"
                              value={editStart}
                              className="h-7 text-sm"
                              disabled={isPending}
                              {...invalidFieldProps("edit-exam-start-error", editErrors.start)}
                              onChange={(e) => {
                                setEditErrors((current) => ({ ...current, start: undefined }));
                                setEditStart(e.target.value);
                              }}
                            />
                            <FieldError id="edit-exam-start-error" message={editErrors.start} />
                            </div>
                            <div className="grid gap-1">
                            <Input
                              id="edit-exam-end"
                              aria-label="Exam end date"
                              type="date"
                              value={editEnd}
                              className="h-7 text-sm"
                              disabled={isPending}
                              {...invalidFieldProps("edit-exam-end-error", editErrors.end)}
                              onChange={(e) => {
                                setEditErrors((current) => ({ ...current, end: undefined }));
                                setEditEnd(e.target.value);
                              }}
                            />
                            <FieldError id="edit-exam-end-error" message={editErrors.end} />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="px-4 text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={handleUpdateExam}
                              disabled={isPending}
                            >
                              <Check className="h-4 w-4" />
                              <span className="sr-only">Save</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={cancelEditing}
                              disabled={isPending}
                            >
                              <X className="h-4 w-4" />
                              <span className="sr-only">Cancel</span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  }
                return (
                  <TableRow key={exam.id} className={isDeleting ? "opacity-50" : ""}>
                    <TableCell className="px-4 font-medium">{exam.title}</TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {formatExamRange(exam.exam_start, exam.exam_end)}
                    </TableCell>
                    <TableCell className="px-4 text-right">
                    <div className="flex justify-end gap-1">
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        disabled={isPending || isDeleting}
                        onClick={() => startEditing(exam)}
                    >
                    <Pencil className="h-4 w-4" />
                    <span className="sr-only">Edit</span>
                    </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        disabled={isPending || isDeleting}
                        onClick={() => handleDeleteExam(exam.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only">Delete</span>
                      </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}