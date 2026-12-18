import io
import unittest
from PIL import Image
from app import create_app, CATEGORIES


class ModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = create_app().test_client()

    def test_health(self):
        self.assertEqual(self.client.get("/health").status_code, 200)

    def test_real_model(self):
        image = io.BytesIO()
        Image.new("RGB", (96, 96), (100, 120, 130)).save(image, "PNG")
        image.seek(0)
        result = self.client.post("/predict", data={"image": (image, "image.png")})
        self.assertEqual(result.status_code, 200)
        self.assertIn(result.json["category"], CATEGORIES)

    def test_missing_image(self):
        self.assertEqual(self.client.post("/predict").status_code, 400)

    def test_invalid_image(self):
        result = self.client.post("/predict", data={"image": (io.BytesIO(b"not an image"), "bad.png")})
        self.assertEqual(result.status_code, 400)

    def test_oversized(self):
        result = self.client.post("/predict", data={"image": (io.BytesIO(b"x" * (7 * 1024 * 1024)), "too-big.png")})
        result.request.input_stream.close()
        self.assertEqual(result.status_code, 413)


if __name__ == "__main__":
    unittest.main()
