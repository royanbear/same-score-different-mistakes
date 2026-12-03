"""Shared settings for Part 1 (data + models + export).

Change the diagnostic choices here, then re-run run_pipeline.py.
"""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
RAW_DIR = REPO / "data" / "raw"                       # the 8 official *.gz files
OUT_DIR = REPO / "exports"                            # what the web UI reads
MODEL_DIR = REPO / "models"                           # frozen models + training logs
AUDIT_KEY_DIR = REPO / "analysis" / "label_audit" / "private"   # never loaded by the UI

SEED = 3001                     # one seed for every random choice
VAL_FRACTION = 0.10             # stratified split of the official training set

DATASETS = {
    "fmnist": {
        "dir": RAW_DIR / "fashion",
        "class_names": ["T-shirt/top", "Trouser", "Pullover", "Dress", "Coat",
                        "Sandal", "Shirt", "Sneaker", "Bag", "Ankle boot"],
    },
    "mnist": {
        "dir": RAW_DIR / "mnist",
        "class_names": [str(d) for d in range(10)],
    },
}

# Experiments: one natural-error case study + one controlled diagnostic.
EXPERIMENTS = {
    "fmnist_natural": {
        "dataset": "fmnist",
        "manip_A": None,
        "manip_B": None,
        "make_audit": False,
    },
    "mnist_diagnostic": {
        "dataset": "mnist",
        # Model A: drop 90% of this class from A's training split.
        "manip_A": {"type": "remove_class", "cls": 7, "fraction": 0.90},
        # Model B: flip 20% of training labels within this pair (both directions).
        "manip_B": {"type": "flip_pair", "pair": [4, 9], "fraction": 0.20},
        "make_audit": True,
    },
}

AUDIT_N = 100                   # altered test labels in the audit copy

# Validation-set hyperparameter grids (test data is never used for selection).
CNN_GRID = {"lr": [1e-3, 5e-4], "max_epochs": 6, "batch_size": 128}
MLP_GRID = {"hidden_layer_sizes": [(256,), (256, 128)], "alpha": [1e-4, 1e-3],
            "max_iter": 30}
