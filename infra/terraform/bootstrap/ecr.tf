# The images live here and not in an environment: both use the same names, and deleting staging must not delete
# the images of production.

resource "aws_ecr_repository" "app" {
  for_each = var.image_repositories

  name                 = each.value
  image_tag_mutability = "IMMUTABLE" # a tag always means the same image
  force_delete         = var.delete_images_on_destroy

  image_scanning_configuration {
    scan_on_push = true # the basic scan, which is free
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "app" {
  for_each   = aws_ecr_repository.app
  repository = each.value.name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Leftovers of unfinished or replaced pushes"
        selection    = { tagStatus = "untagged", countType = "sinceImagePushed", countUnit = "days", countNumber = 7 }
        action       = { type = "expire" }
      },
      {
        # An image that this rule looks at is safe from the next one, however old it is.
        # .github/workflows/keep-released-images.yml gives the tag.
        rulePriority = 2
        description  = "Keep what production ran lately"
        selection    = { tagStatus = "tagged", tagPrefixList = ["production-"], countType = "imageCountMoreThan", countNumber = 20 }
        action       = { type = "expire" }
      },
      {
        rulePriority = 3
        description  = "Keep the newest images"
        selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = var.images_to_keep }
        action       = { type = "expire" }
      },
    ]
  })
}
