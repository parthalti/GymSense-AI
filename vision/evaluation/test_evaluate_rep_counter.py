import unittest

from evaluate_rep_counter import match_events, predicted_events


class RepCounterEvaluationTests(unittest.TestCase):
    def test_counts_only_full_down_up_cycle(self):
        rows = [
            {"exercise": "Squat", "timestamp": "0.0", "angle": "170", "visible": "1"},
            {"exercise": "Squat", "timestamp": "0.5", "angle": "105", "visible": "1"},
            {"exercise": "Squat", "timestamp": "1.0", "angle": "120", "visible": "1"},
            {"exercise": "Squat", "timestamp": "1.5", "angle": "160", "visible": "1"},
            {"exercise": "Squat", "timestamp": "2.0", "angle": "100", "visible": "1"},
            {"exercise": "Squat", "timestamp": "2.5", "angle": "165", "visible": "1"},
        ]
        self.assertEqual(predicted_events(rows), [1.5, 2.5])

    def test_invisible_landmarks_are_ignored(self):
        rows = [
            {"exercise": "Bicep curl", "timestamp": "0", "angle": "170", "visible": "1"},
            {"exercise": "Bicep curl", "timestamp": "1", "angle": "50", "visible": "0"},
            {"exercise": "Bicep curl", "timestamp": "2", "angle": "150", "visible": "1"},
        ]
        self.assertEqual(predicted_events(rows), [])

    def test_event_matching_counts_false_positives_and_negatives(self):
        result = match_events([1.0, 3.0, 8.0], [1.2, 5.0], tolerance=0.5)
        self.assertEqual((result.tp, result.fp, result.fn), (1, 2, 1))


if __name__ == "__main__":
    unittest.main()
