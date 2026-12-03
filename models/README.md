# Frozen models

One folder per experiment, written by `pipeline/run_pipeline.py`:

- `model_A_cnn.pt`: PyTorch `SmallCNN` state dict (load with `pipeline/models.py`)
- `model_B_mlp.joblib`: scikit-learn `MLPClassifier`
- `test_probs.npz`: `ids`, `y`, `probs_A`, `probs_B` at full precision
- `training_log.json`: every validation trial and the selected setting

These models are frozen for evaluation. Hyperparameters were chosen on the validation split only; the test set was predicted once, after freezing.
