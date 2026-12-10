import csv
import tempfile
import unittest
from pathlib import Path

from validate_dataset import validate_csv


FIELDS = ["session_id", "exercise", "timestamp", "angle", "visible", "ground_truth_rep"]


class DatasetValidationTests(unittest.TestCase):
    def write_csv(self, rows):
        temp = tempfile.NamedTemporaryFile(mode="w", newline="", encoding="utf-8",
                                           suffix=".csv", delete=False)
        self.addCleanup(lambda: Path(temp.name).unlink(missing_ok=True))
        writer = csv.DictWriter(temp, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
        temp.close()
        return Path(temp.name)

    def row(self, session, timestamp, label, exercise="Squat"):
        return {"session_id": session, "exercise": exercise, "timestamp": timestamp,
                "angle": "120", "visible": "1", "ground_truth_rep": str(label)}

    def test_valid_dataset_reports_label_balance_and_sessions(self):
        path = self.write_csv([
            self.row("s1", "0.0", 0), self.row("s1", "1.0", 1),
            self.row("s2", "0.0", 0), self.row("s2", "1.0", 1),
        ])
        report = validate_csv(path)
        self.assertEqual(report["errors"], [])
        self.assertTrue(report["evaluation_ready"])
        self.assertTrue(report["held_out_ready"])
        self.assertEqual(report["exercises"]["Squat"]["sessions"], 2)

    def test_duplicate_sample_is_rejected(self):
        path = self.write_csv([
            self.row("s1", "0.0", 0), self.row("s1", "0.0", 1),
        ])
        report = validate_csv(path)
        self.assertTrue(any("duplicate" in error for error in report["errors"]))
        self.assertFalse(report["evaluation_ready"])

    def test_invalid_angle_and_label_are_reported(self):
        row = self.row("s1", "0.0", 0)
        row["angle"] = "999"
        row["ground_truth_rep"] = "maybe"
        report = validate_csv(self.write_csv([row]))
        self.assertTrue(any("angle" in error for error in report["errors"]))
        self.assertTrue(any("ground_truth_rep" in error for error in report["errors"]))

    def test_single_session_is_not_held_out_ready(self):
        path = self.write_csv([self.row("s1", "0.0", 0), self.row("s1", "1.0", 1)])
        report = validate_csv(path)
        self.assertTrue(report["evaluation_ready"])
        self.assertFalse(report["held_out_ready"])

    def test_missing_columns_are_rejected(self):
        path = self.write_csv([self.row("s1", "0.0", 0)])
        content = path.read_text(encoding="utf-8")
        path.write_text("session_id,exercise\ns1,Squat\n", encoding="utf-8")
        report = validate_csv(path)
        self.assertTrue(any("Missing required columns" in error for error in report["errors"]))


if __name__ == "__main__":
    unittest.main()
