"""Read-only inference service for the original Takalot image model."""
import os
from pathlib import Path

from flask import Flask, jsonify, request
import numpy as np
from PIL import Image, UnidentifiedImageError
import tensorflow as tf

CATEGORIES = ("pip", "handel_door", "power_socket")
MODEL_PATH = Path(__file__).resolve().parent / "model" / "best_model.hdf5"
Image.MAX_IMAGE_PIXELS = 12_000_000


class LegacyDepthwiseConv2D(tf.keras.layers.DepthwiseConv2D):
    """Support the original HDF5 model's redundant groups=1 setting."""
    def __init__(self, *args, groups=1, **kwargs):
        if groups != 1:
            raise ValueError("Unsupported depthwise groups")
        super().__init__(*args, **kwargs)


def load_classifier():
    return tf.keras.models.load_model(
        MODEL_PATH, compile=False,
        custom_objects={"DepthwiseConv2D": LegacyDepthwiseConv2D},
    )


def prepare_image(image, target_size=(96, 96)):
    image = image.convert("RGB").resize(target_size)
    return np.expand_dims(np.asarray(image, dtype=np.float32) / 255.0, axis=0)


def create_app(model=None):
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024
    predictor = model if model is not None else load_classifier()

    @app.get("/health")
    def health():
        return jsonify(status="ok")

    @app.errorhandler(413)
    def oversized(_error):
        return jsonify(error="Image is too large"), 413

    @app.post("/predict")
    def predict():
        file = request.files.get("image")
        if not file:
            return jsonify(error="No image provided"), 400
        try:
            with Image.open(file.stream) as image:
                if image.format not in {"JPEG", "PNG", "WEBP"}:
                    return jsonify(error="Unsupported image format"), 415
                if image.width * image.height > Image.MAX_IMAGE_PIXELS:
                    return jsonify(error="Image dimensions are too large"), 413
                features = prepare_image(image)
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
            return jsonify(error="Invalid image"), 400

        try:
            scores = np.asarray(predictor([features], training=False))
            if scores.shape != (1, len(CATEGORIES)) or not np.isfinite(scores).all():
                raise ValueError("Unexpected model output")
            return jsonify(category=CATEGORIES[int(np.argmax(scores[0]))])
        except Exception:
            app.logger.error("Inference failed")
            return jsonify(error="Inference unavailable"), 503

    return app


if __name__ == "__main__":
    create_app().run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")), debug=False)
