import com.sun.source.util.JavacTask;
import com.sun.source.util.TaskEvent;
import com.sun.source.util.TaskListener;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.TypeElement;
import javax.lang.model.type.TypeKind;
import javax.lang.model.util.ElementFilter;
import javax.tools.JavaCompiler;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;

/**
 * Compiles one file, like javac, and prints the name of the first class in it that can be started. Doing both in one
 * Java saves starting a second one. No code of the file runs here: annotation processors are off.
 */
public final class Compile {
    public static void main(String[] args) throws Exception {
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        StandardJavaFileManager files = compiler.getStandardFileManager(null, null, StandardCharsets.UTF_8);
        List<String> options = List.of("-proc:none", "-implicit:none", "-encoding", "UTF-8", "-cp", "/work", "-d", ".");
        JavacTask task = (JavacTask) compiler.getTask(null, files, null, options, null, files.getJavaFileObjects(args[0]));
        List<String> found = new ArrayList<>();
        task.addTaskListener(new TaskListener() {
            @Override
            public void finished(TaskEvent event) {
                if (event.getKind() == TaskEvent.Kind.ANALYZE && event.getTypeElement() != null) look(event.getTypeElement(), task, found);
            }
        });
        if (!task.call()) System.exit(1);
        if (found.isEmpty()) {
            System.err.println(args[0] + ": error: no class has a method \"public static void main(String[] args)\"");
            System.exit(1);
        }
        System.out.println(found.get(0));
    }

    private static void look(TypeElement type, JavacTask task, List<String> found) {
        for (ExecutableElement method : ElementFilter.methodsIn(type.getEnclosedElements())) {
            if (method.getSimpleName().contentEquals("main")
                    && method.getModifiers().containsAll(Set.of(Modifier.PUBLIC, Modifier.STATIC))
                    && method.getReturnType().getKind() == TypeKind.VOID
                    && method.getParameters().size() == 1
                    && method.getParameters().get(0).asType().toString().equals("java.lang.String[]")) {
                found.add(task.getElements().getBinaryName(type).toString());
            }
        }
        for (TypeElement inner : ElementFilter.typesIn(type.getEnclosedElements())) look(inner, task, found);
    }
}
