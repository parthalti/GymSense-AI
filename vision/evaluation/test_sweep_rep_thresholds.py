import unittest

from sweep_rep_thresholds import predict


class ThresholdSweepTests(unittest.TestCase):
    def test_candidate_thresholds_detect_complete_cycle(self):
        rows = [
            {"timestamp": "0.0", "angle": "170", "visible": "1"},
            {"timestamp": "0.5", "angle": "105", "visible": "1"},
            {"timestamp": "1.0", "angle": "160", "visible": "1"},
        ]
        self.assertEqual(predict(rows, down=110, up=150), [1.0])

    def test_invisible_samples_do_not_change_phase(self):
        rows = [
            {"timestamp": "0.0", "angle": "170", "visible": "1"},
            {"timestamp": "0.5", "angle": "90", "visible": "0"},
            {"timestamp": "1.0", "angle": "160", "visible": "1"},
        ]
        self.assertEqual(predict(rows, down=110, up=150), [])

    def test_unsorted_rows_are_sorted_before_prediction(self):
        rows = [
            {"timestamp": "1.0", "angle": "160", "visible": "1"},
            {"timestamp": "0.5", "angle": "105", "visible": "1"},
            {"timestamp": "0.0", "angle": "170", "visible": "1"},
        ]
        self.assertEqual(predict(rows, down=110, up=150), [1.0])


if __name__ == "__main__":
    unittest.main()
