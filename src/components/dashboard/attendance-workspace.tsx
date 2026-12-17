"use client";

import { useState } from "react";
import { DataModuleView, type DataModuleColumn } from "@/components/dashboard/data-module-view";

const studentColumns: DataModuleColumn[] = [
  { key: "schoolName", label: "School" },
  { key: "attendanceDate", label: "Date", format: "date" },
  { key: "gradeCode", label: "Grade" },
  { key: "streamCode", label: "Stream" },
  { key: "enrolledCount", label: "Enrolled", format: "number" },
  { key: "presentCount", label: "Present", format: "number" },
  { key: "absentCount", label: "Absent", format: "number" },
];

const staffColumns: DataModuleColumn[] = [
  { key: "schoolName", label: "School" },
  { key: "attendanceDate", label: "Date", format: "date" },
  { key: "staffCategoryCode", label: "Staff category" },
  { key: "totalCount", label: "Total", format: "number" },
  { key: "presentCount", label: "Present", format: "number" },
  { key: "absentCount", label: "Absent", format: "number" },
  { key: "onLeaveCount", label: "On leave", format: "number" },
];

export function AttendanceWorkspace() {
  const [view, setView] = useState<"students" | "staff">("students");
  const isStudents = view === "students";
  return (
    <div>
      <div className="workspace-page workspace-subheading">
        <div>
          <p className="eyebrow">MONITORING</p>
          <h1>Attendance</h1>
          <p className="workspace-description">Review school attendance submissions within your assigned geographic scope.</p>
        </div>
        <div className="button-tabs" role="tablist" aria-label="Attendance record type">
          <button type="button" role="tab" aria-selected={isStudents} onClick={() => setView("students")}>Student attendance</button>
          <button type="button" role="tab" aria-selected={!isStudents} onClick={() => setView("staff")}>Staff attendance</button>
        </div>
      </div>
      <DataModuleView
        key={view}
        title={isStudents ? "Student attendance records" : "Staff attendance records"}
        description={isStudents ? "Daily attendance counts submitted by schools. This view contains aggregate records, not student-level identities." : "Daily staff attendance counts submitted by schools."}
        endpoint={isStudents ? "/api/v1/admin/attendance/students" : "/api/v1/admin/attendance/staff"}
        columns={isStudents ? studentColumns : staffColumns}
      />
    </div>
  );
}
