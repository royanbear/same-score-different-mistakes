# Comparing two classifiers' errors

## Natural errors on Fashion-MNIST

The CNN classified **9,016 of 10,000** images correctly (90.16%) and the MLP classified **8,905** correctly (89.05%). Their accuracies were 1.11 percentage points apart. Both models were correct on 8,552 images and both were wrong on 631. The remaining **817 images** had exactly one correct prediction, including 464 for which only the CNN was correct and 353 for which only the MLP was correct. All counts use the [frozen predictions](https://github.com/royanbear/same-score-different-mistakes/blob/e2ba9eef1784694878e0021145379746859cc8fb/exports/fmnist_natural/predictions.json) and the original recorded labels.

![Two Shirt images with their predictions and top-class scores](figures/VisML-Team6-Shirt-Comparison.png)

**Figure.** Two author-selected Fashion-MNIST test images with recorded label Shirt. On image 04803 (left), the CNN predicts T-shirt/top with a score of 0.9731. On 07910 (right), the MLP predicts T-shirt/top with a score of 0.9880. In each case, the other model predicts Shirt. Each value is the model's score for its own predicted class. The scores are uncalibrated.

The confusion matrices count images with each recorded and predicted class for one model at a time. Selecting the same recorded class in the joint correctness groups shows which other model got each image right. The linked image details expose both scores on that image. The two case records give the gallery selection, rank, screenshot, corresponding confusion-cell counts, and uncertainty for [04803](../evaluation/cases/fmnist-test-04803.md) and [07910](../evaluation/cases/fmnist-test-07910.md).

The technical checks compare both original-label exports (20,000 rows across MNIST and Fashion-MNIST) against their CSV counterparts. They also exercise the two Shirt selections, gallery order and displayed scores, and the corresponding detail panels. These checks establish consistency between the dashboard and the frozen records. The worked examples are author observations. External reviewer observations and a walkthrough of these exact two examples in Boxer remain open.

## Supporting analysis on altered MNIST labels

A separate MNIST audit deliberately changes 100 test labels while keeping images and predictions fixed. At least one model disagreed with the recorded audit label on 546 images. For each candidate we took the highest top-class score among the disagreeing models. We retained the 235 candidates scoring at least 0.90, sorted by descending score with ties broken by stable sample ID, and inspected the first 100. The script used the scoring key after ranking.

The first 100 checks recovered 89 changed labels, for **precision@100 = 89%** and **recovery = 89%**. As a comparison, 1,000 samples of 100 distinct candidates drawn from the full disagreement pool recovered an average of **18.308** changes (SD 3.403, empirical central 95% range 12–25). The random generator was xorshift32 with seed 3001. The [ranking procedure](../analysis/label_audit/README.md) and [aggregate results](../analysis/label_audit/results.json) document the inputs and sampling configuration.

This result measures retrieval of planted changes under this corruption procedure. Agreement between the two models is already informative here. They predicted the same alternative label for 147 candidates, of which 99 had planted changes. The comparison with uniform sampling does not isolate how much of the retrieval gain comes from the scores themselves.

## Related work

[Squares](https://doi.org/10.1109/TVCG.2016.2598828) groups predictions by class and outcome, displays score distributions, and links aggregate patterns to individual records. [Boxer](https://doi.org/10.1111/cgf.13972) supports comparisons over shared instances through coordinated selections and set operations, including intersection and difference. Our dashboard places one model's top-class score on each axis within four joint correctness groups and links the points to their images. The two Fashion-MNIST examples illustrate that inspection path. They leave the relative usability of the approaches unmeasured. Publication details are in [references.bib](references.bib).
