



                                                                                                         




   
from random import randint, choice, sample, shuffle
from threading import Lock
from math import isqrt
from fractions import Fraction
from contextvars import ContextVar
from html import escape as _svg_escape
from base64 import urlsafe_b64encode
from ... import mathjax, sections

                                                                                
                                                                 

from random import randint, choice, shuffle
from threading import Lock
from sympy import symbols, expand, latex, simplify, sqrt, Integer
_algebra_x, _algebra_y, _algebra_a, _algebra_b = symbols('x y a b')
_algebra_TOPICS = ['Algebraic Language', 'Properties of Operations', 'Combining Like Terms', 'Multiplication of Algebraic Expressions', 'Dividing Polynomials by Integers and Monomials', 'Products and Squares of Binomials', 'Substitution into Algebraic Expressions', 'Equivalent Algebraic Expressions', 'Squares, Cubes and Roots of Monomials', 'Exam-Style Mixed Algebra']
_algebra_FAMILIES = {'Algebraic Language': ['identify_coefficient', 'identify_constant', 'translate_sum', 'translate_product', 'evaluate_worded'], 'Properties of Operations': ['distribute', 'associate', 'commute', 'factor_common', 'distribute_negative'], 'Combining Like Terms': ['sum_linear', 'subtract_linear', 'sum_quadratic', 'nested_like_terms', 'two_variables'], 'Multiplication of Algebraic Expressions': ['monomial_times_binomial', 'monomial_times_trinomial', 'two_brackets', 'two_variable_product', 'signed_distribution'], 'Dividing Polynomials by Integers and Monomials': ['divide_integer', 'divide_x', 'divide_xy', 'cancel_common_factor', 'divide_monomial_powers'], 'Products and Squares of Binomials': ['square_sum', 'square_difference', 'conjugates', 'two_linear_factors', 'cross_terms'], 'Substitution into Algebraic Expressions': ['single_variable', 'two_variables', 'three_variables', 'bracketed_substitution', 'evaluate_after_simplify'], 'Equivalent Algebraic Expressions': ['equivalent_expand', 'equivalent_group', 'equivalent_subtract', 'equivalent_factor', 'compare_two_forms'], 'Squares, Cubes and Roots of Monomials': ['square_monomial', 'cube_monomial', 'root_positive', 'root_perfect_square', 'square_brackets'], 'Exam-Style Mixed Algebra': ['expand_simplify', 'division_simplify', 'two_bracket_combination', 'substitute_after_expand', 'quadratic_simplify']}
_algebra_lock = Lock()
_algebra_decks = {}

def _algebra_mode(skill, level):
    with _algebra_lock:
        key = (skill, level)
        if not _algebra_decks.get(key):
            modes = list(_algebra_FAMILIES[skill])
            shuffle(modes)
            _algebra_decks[key] = modes
        return _algebra_decks[key].pop()

def _algebra_tex(expr):
    return latex(expr)

def _algebra_render(expr):
    return mathjax(_algebra_tex(expr))

def _algebra_different_options(correct, var=_algebra_x):
                                                                          
    offsets = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6] if not getattr(correct, 'free_symbols', set()) else [1, -1, 2, -2, 3, -3, var, -var, 2 * var, -2 * var, var ** 2, -var ** 2, 2 * var ** 2, -2 * var ** 2, 5, -5, var + 1]
    shuffle(offsets)
    options = [expand(correct)]
    for delta in offsets:
        option = expand(correct + delta)
        if not any((simplify(option - prior) == 0 for prior in options)):
            options.append(option)
        if len(options) == 6:
            break
    if len(options) != 6:
        raise ValueError('Could not create six distinct options')
    shuffle(options)
    return options

def _algebra_question(skill, mode, level):
                                                                                       
    advanced = level == 'advanced'
    k = randint(2, 7 if advanced else 5)
    m = randint(2, 7 if advanced else 5)
    n = randint(1, 8)
    s = choice([-1, 1])
    instruction = 'Simplify the following expression fully:'
    rule = 'None.'
    hint = 'Identify like terms and apply the correct algebraic operation.'
    if skill == 'Algebraic Language':
        instruction = 'Which expression represents the statement correctly?'
        if mode == 'identify_coefficient':
            expr = k * _algebra_x + n
            instruction = 'Determine the coefficient of x in the expression:'
            solution = Integer(k)
            return (_algebra_tex(expr), instruction, solution, 'None.', 'The coefficient is the number multiplying x.', ['Identify the term containing x.', _algebra_render(k * _algebra_x), 'Read the number multiplying x.', _algebra_render(solution)], 'Look at the number multiplying the variable.')
        if mode == 'identify_constant':
            expr = k * _algebra_x - n
            solution = Integer(-n)
            instruction = 'Determine the constant term in the expression:'
            return (_algebra_tex(expr), instruction, solution, 'None.', 'The constant term does not contain a variable.', ['Identify the term without x.', _algebra_render(solution)], 'A constant term has no letter attached.')
        if mode == 'translate_sum':
            q = f'\\text{{The sum of {k} times a number x and {n}.}}'
            expr = k * _algebra_x + n
        elif mode == 'translate_product':
            q = f'\\text{{Multiply the sum of x and {n} by {k}.}}'
            expr = k * (_algebra_x + n)
        else:
            q = f'\\text{{A shop sells x pens at R{k} each and charges R{n} for delivery.}}'
            expr = k * _algebra_x + n
        instruction = 'Select the algebraic expression that matches the statement:'
        steps = ['Translate each part of the statement into algebraic terms.', _algebra_render(expr)]
        return (q, instruction, expr, 'None.', 'Identify what is multiplied and what is added.', steps, 'Decide which operations are described by the words.')
    if skill == 'Properties of Operations':
        if mode == 'distribute':
            raw = k * (_algebra_x + n)
            rule = 'a(b+c)=ab+ac'
        elif mode == 'associate':
            raw = k * (_algebra_x + m + n)
            rule = '(a+b)+c=a+(b+c)'
        elif mode == 'commute':
            raw = k * _algebra_x + n * _algebra_x
            rule = 'ab=ba'
        elif mode == 'factor_common':
            raw = k * m * _algebra_x + k * n
            rule = 'ab+ac=a(b+c)'
        else:
            raw = -k * (_algebra_x - n)
            rule = 'a(b-c)=ab-ac'
        target = expand(raw)
        if mode == 'factor_common':
            instruction = 'Select the expression equivalent to the following expression:'
            target = k * (m * _algebra_x + n)
            steps = ['Identify the common factor.', _algebra_render(k), 'Divide each term by this factor.', _algebra_render(target)]
        else:
            steps = ['Apply the relevant property of operations.', _algebra_render(raw), 'Simplify the expression.', _algebra_render(target)]
        if mode == 'distribute':
            q = f'{k}(x+{n})'
        elif mode == 'associate':
            q = f'{k}(x+{m}+{n})'
        elif mode == 'commute':
            q = f'{k}x+{n}x'
        elif mode == 'factor_common':
            q = f'{k * m}x+{k * n}'
        else:
            q = f'-{k}(x-{n})'
        return (q, instruction, target, rule, 'Use the correct operation property to rewrite the expression.', steps, 'Look for a common factor or brackets to expand.')
    if skill == 'Combining Like Terms':
        if mode == 'sum_linear':
            raw = k * _algebra_x + n + (m * _algebra_x - s * n)
        elif mode == 'subtract_linear':
            raw = k * _algebra_x + n - (m * _algebra_x - s * n)
        elif mode == 'sum_quadratic':
            raw = k * _algebra_x ** 2 + n * _algebra_x - 3 + (m * _algebra_x ** 2 - s * _algebra_x + 2)
        elif mode == 'nested_like_terms':
            raw = k * _algebra_x + (m * _algebra_x - (n * _algebra_x - 2))
        else:
            raw = k * _algebra_x + m * _algebra_y + (n * _algebra_x - 2 * _algebra_y)
        target = expand(raw)
        if mode == 'sum_linear':
            q = f'({k}x+{n})+({m}x-({s * n}))'
        elif mode == 'subtract_linear':
            q = f'({k}x+{n})-({m}x-({s * n}))'
        elif mode == 'sum_quadratic':
            q = f'({k}x^2+{n}x-3)+({m}x^2-{s}x+2)'
        elif mode == 'nested_like_terms':
            q = f'{k}x+({m}x-({n}x-2))'
        else:
            q = f'({k}x+{m}y)+({n}x-2y)'
        return (q, instruction, target, 'None.', 'Add or subtract the coefficients of terms with the same letters and powers.', ['Remove the brackets, paying attention to subtraction.', _algebra_render(expand(raw)), 'Add like terms.', _algebra_render(target)], 'Group terms with identical variables and powers.')
    if skill == 'Multiplication of Algebraic Expressions':
        if mode == 'monomial_times_binomial':
            raw = k * _algebra_x * (m * _algebra_x + n)
        elif mode == 'monomial_times_trinomial':
            raw = k * _algebra_x * (m * _algebra_x ** 2 + n * _algebra_x - 2)
        elif mode == 'two_brackets':
            raw = (_algebra_x + k) * (_algebra_x - n)
        elif mode == 'two_variable_product':
            raw = k * _algebra_x * _algebra_y * (m * _algebra_x + n * _algebra_y)
        else:
            raw = -k * _algebra_x * (_algebra_x - n)
        target = expand(raw)
        return (_algebra_tex(raw), 'Expand the brackets and simplify:', target, 'a(b+c)=ab+ac', 'Multiply each term in one bracket by every required term in the other bracket.', ['Expand the brackets.', _algebra_render(raw), 'Multiply the terms and add like terms.', _algebra_render(target)], 'Remember that every term inside a bracket must be multiplied.')
    if skill == 'Dividing Polynomials by Integers and Monomials':
        if mode == 'divide_integer':
            divisor = Integer(k)
            target = m * _algebra_x + n
            raw = divisor * target
        elif mode == 'divide_x':
            divisor = k * _algebra_x
            target = m * _algebra_x + n
            raw = divisor * target
        elif mode == 'divide_xy':
            divisor = k * _algebra_x * _algebra_y
            target = m * _algebra_x + n * _algebra_y
            raw = divisor * target
        elif mode == 'cancel_common_factor':
            divisor = k * _algebra_x
            target = m * _algebra_x ** 2 + n * _algebra_x + 2
            raw = divisor * target
        else:
            divisor = k * _algebra_x ** 2
            target = m * _algebra_x ** 2 + n * _algebra_x
            raw = divisor * target
        numerator = expand(raw)
        q = f'\\frac{{{_algebra_tex(numerator)}}}{{{_algebra_tex(divisor)}}}'
        return (q, 'Simplify by dividing every term:', expand(target), '\\frac{a+b}{c}=\\frac{a}{c}+\\frac{b}{c}', 'Divide each term in the numerator by the same monomial.', ['Split the numerator into separate terms and divide.', mathjax(q), 'Cancel common numerical and algebraic factors.', _algebra_render(target)], 'Divide the coefficients and subtract exponents of like bases.')
    if skill == 'Products and Squares of Binomials':
        if mode == 'square_sum':
            raw = (_algebra_x + k) ** 2
            rule = '(a+b)^2=a^2+2ab+b^2'
        elif mode == 'square_difference':
            raw = (_algebra_x - k) ** 2
            rule = '(a-b)^2=a^2-2ab+b^2'
        elif mode == 'conjugates':
            raw = (_algebra_x + k) * (_algebra_x - k)
            rule = '(a+b)(a-b)=a^2-b^2'
        elif mode == 'two_linear_factors':
            raw = (k * _algebra_x + n) * (_algebra_x - m)
            rule = '(a+b)(c+d)=ac+ad+bc+bd'
        else:
            raw = (_algebra_x + k) * (_algebra_x + m)
            rule = '(a+b)(c+d)=ac+ad+bc+bd'
        target = expand(raw)
        return (_algebra_tex(raw), 'Expand and simplify fully:', target, rule, 'Multiply each term correctly; the middle terms must not be omitted.', ['Write the full product.', _algebra_render(raw), 'Expand and add like terms.', _algebra_render(target)], 'Remember to include both cross products.')
    if skill == 'Substitution into Algebraic Expressions':
        q, instr, result, formula, reason, steps, hint = _algebra_numeric_task(skill, mode, level)
        return (q, instr.replace('Evaluate the following expression', 'Select the value of the following expression'), Integer(result), formula, reason, steps, hint)
    if skill == 'Equivalent Algebraic Expressions':
        if mode == 'equivalent_expand':
            raw = k * (_algebra_x + n)
        elif mode == 'equivalent_group':
            raw = k * _algebra_x + n * _algebra_x + (m * _algebra_x - 2)
        elif mode == 'equivalent_subtract':
            raw = k * _algebra_x + n - (m * _algebra_x - n)
        elif mode == 'equivalent_factor':
            raw = k * m * _algebra_x + k * n
        else:
            raw = (_algebra_x + k) * (_algebra_x - n)
        target = expand(raw)
        return (_algebra_tex(raw), 'Select an equivalent simplified expression:', target, 'None.', 'Equivalent expressions have the same value for all allowed values of the variable.', ['Expand brackets if necessary.', _algebra_render(raw), 'Add like terms.', _algebra_render(target)], 'Two expressions are equivalent when they simplify to the same result.')
    if skill == 'Squares, Cubes and Roots of Monomials':
        if mode == 'square_monomial':
            raw = (k * _algebra_x) ** 2
            target = k * k * _algebra_x * _algebra_x
        elif mode == 'cube_monomial':
            raw = (k * _algebra_x) ** 3
            target = k ** 3 * _algebra_x ** 3
        elif mode == 'root_positive':
            raw = sqrt(k * k * _algebra_x * _algebra_x)
            target = k * _algebra_x
        elif mode == 'root_perfect_square':
            raw = sqrt((k * _algebra_x + n) ** 2)
            target = k * _algebra_x + n
        else:
            raw = (k * _algebra_x - n) ** 2
            target = expand(raw)
        if mode in ('root_positive', 'root_perfect_square'):
            instruction = 'Simplify the following expression, given that x is positive:'
            reason = 'The principal square root is non-negative; here x is positive.'
        else:
            reason = 'Apply the power to the coefficient and the variable, or expand the brackets.'
        return (_algebra_tex(raw), instruction, expand(target), 'None.', reason, ['Apply the square, cube or square-root rule.', _algebra_render(raw), 'Simplify the expression.', _algebra_render(expand(target))], 'Pay attention to brackets and the power of each factor.')
    if skill == 'Exam-Style Mixed Algebra':
        if mode == 'expand_simplify':
            raw = (k * _algebra_x + n) * (_algebra_x - m) + m * _algebra_x ** 2
        elif mode == 'division_simplify':
            raw = (k * m * _algebra_x ** 2 + k * n * _algebra_x) / (k * _algebra_x)
        elif mode == 'two_bracket_combination':
            raw = k * (_algebra_x + n) - m * (_algebra_x - k)
        elif mode == 'substitute_after_expand':
            raw = (_algebra_x + k) ** 2 - (_algebra_x - k) ** 2
        else:
            raw = k * _algebra_x ** 2 + m * _algebra_x - n - (m * _algebra_x ** 2 - k * _algebra_x + n)
        target = expand(raw).cancel()
        return (_algebra_tex(raw), 'Without using a calculator, simplify fully:', target, 'None.', 'Follow the order of operations: expand or divide first, then add like terms.', ['Carry out the bracket or division operations.', _algebra_render(raw), 'Collect and simplify like terms.', _algebra_render(target)], 'Complete each operation before combining like terms.')
    raise ValueError('Unsupported symbolic question family')

def _algebra_numeric_task(skill, mode, level):
                                                                                        
    k = randint(2, 8 if level == 'advanced' else 6)
    n = randint(2, 9)
    m = randint(-5, 5)
    with _algebra_lock:
        previous = _algebra_recent_values.get((skill, level), ())
        candidates = [i for i in range(-7, 9) if i not in previous and i != 0]
        v = choice(candidates)
        _algebra_recent_values[(skill, level)] = (list(previous) + [v])[-3:]
    if skill == 'Algebraic Language':
        raw = k * _algebra_x + n if mode != 'identify_constant' else k * _algebra_x - n
        answer = k if mode != 'identify_constant' else -n
        name = 'coefficient of x' if mode != 'identify_constant' else 'constant term'
        return (_algebra_tex(raw), f'Determine the {name} in:', answer, 'None.', f'The {name} is read directly from the expression.', ['Identify the relevant term.', _algebra_render(answer)], 'Find the relevant number in the expression.')
    if skill == 'Properties of Operations':
        raw = k * (_algebra_x + n) if mode in ('distribute', 'commute') else k * (_algebra_x - n)
    elif skill == 'Combining Like Terms':
        raw = k * _algebra_x + n + (n * _algebra_x + m) if mode != 'subtract_linear' else k * _algebra_x + n - (n * _algebra_x + m)
    elif skill == 'Multiplication of Algebraic Expressions':
        raw = k * _algebra_x * (_algebra_x + n) if mode != 'two_brackets' else (_algebra_x + k) * (_algebra_x + n)
    elif skill == 'Dividing Polynomials by Integers and Monomials':
        raw = (k * _algebra_x ** 2 + k * n * _algebra_x) / (k * _algebra_x)
    elif skill == 'Products and Squares of Binomials':
        raw = (_algebra_x + k) ** 2 if mode != 'conjugates' else (_algebra_x + k) * (_algebra_x - k)
    elif skill == 'Substitution into Algebraic Expressions':
        if mode == 'single_variable':
            raw = k * _algebra_x + n
        elif mode == 'two_variables':
            raw = k * _algebra_x + n * _algebra_y
        elif mode == 'three_variables':
            raw = k * _algebra_x + n * _algebra_y - _algebra_a
        elif mode == 'bracketed_substitution':
            raw = k * (_algebra_x + n * _algebra_y)
        else:
            raw = k * (_algebra_x + n) - m * _algebra_x
    elif skill == 'Equivalent Algebraic Expressions':
        raw = k * (_algebra_x + n) - k * n if mode != 'compare_two_forms' else (_algebra_x + k) ** 2 - (_algebra_x - k) ** 2
    elif skill == 'Squares, Cubes and Roots of Monomials':
        if mode == 'square_monomial':
            raw = (k * _algebra_x) ** 2
        elif mode == 'cube_monomial':
            raw = (k * _algebra_x) ** 3
        elif mode == 'root_positive':
            raw = sqrt((k * _algebra_x) ** 2)
        elif mode == 'root_perfect_square':
            raw = sqrt((k * _algebra_x + n) ** 2)
        else:
            raw = (k * _algebra_x - n) ** 2
    else:
        raw = (k * _algebra_x + n) * (_algebra_x - m) - k * _algebra_x ** 2
    subs = {_algebra_x: v, _algebra_y: randint(1, 4), _algebra_a: randint(1, 4)}
    result = simplify(raw.subs(subs))
    if not result.is_Integer:
        raise ValueError(f'Non-integer numeric question: {result}')
    given = ',\\ '.join((f'{symbol}={subs[symbol]}' for symbol in (_algebra_x, _algebra_y, _algebra_a) if symbol in raw.free_symbols))
    q = _algebra_tex(raw)
    instruction = f'Evaluate the following expression for \\({given}\\):'
    subs_expr = raw.subs(subs)
    steps = ['Substitute the given value of each variable.', _algebra_render(subs_expr), 'Follow BODMAS and calculate.', _algebra_render(result)]
    return (q, instruction, int(result), 'None.', 'Substitute the given numbers into the expression before calculating.', steps, 'Replace each variable with its given number, then calculate in the correct order.')

def _algebra_selections(skill, mode, level, question_type):
    if question_type == 'dropdown':
        question, instruction, value, formula, reason, steps, hint = _algebra_numeric_task(skill, mode, level)
        choices = [value]
        for offset in sample([-9, -7, -5, -3, -2, -1, 1, 2, 3, 5, 7, 9], 12):
            item = value + offset
            if item not in choices:
                choices.append(item)
            if len(choices) == 6:
                break
        shuffle(choices)
        answer = str(value)
        private = {'answer': answer, 'answer_mathjax': mathjax(answer), 'solution': sections(question, formula, reason, steps, answer), 'display_type': 'dropdown', 'mcq_options': [{'value': letter, 'mathjax': mathjax(str(item)), 'label': str(item)} for letter, item in zip('ABCDEF', choices)], 'correct_choice': 'ABCDEF'[choices.index(value)]}
        return question, instruction + ' Select your answer from the dropdown.', 'mcq', value, private, hint
    question, instruction, target, formula, reason, steps, hint = _algebra_question(skill, mode, level)
    if question_type == 'true_false':
        is_true = choice([True, False])
        changed = target if is_true else expand(target + choice([2, -3, 4, -5]) * (_algebra_x if target.free_symbols else 1))
        statement = rf'{question} = {_algebra_tex(changed)}'
        final = r'\text{True}' if is_true else r'\text{False}'
        relation = '=' if is_true else r'\ne'
        work = ['Simplify the left-hand expression using the relevant algebraic rules.', mathjax(rf'{question} = {_algebra_tex(target)}'), 'Compare the simplified result with the statement.', mathjax(rf'{_algebra_tex(target)} {relation} {_algebra_tex(changed)}')]
        private = {'answer': final, 'answer_mathjax': mathjax(final), 'solution': sections(statement, formula, reason, work, final), 'display_type': 'true_false', 'mcq_options': [{'value': 'A', 'mathjax': mathjax(r'\text{True}'), 'label': 'True'}, {'value': 'B', 'mathjax': mathjax(r'\text{False}'), 'label': 'False'}], 'correct_choice': 'A' if is_true else 'B'}
        return statement, 'State if the following statement is True or False:', 'mcq', 0, private, 'Simplify the expression on the left before comparing both sides.'
    choices = _algebra_different_options(target, var=_algebra_y if skill == 'Combining Like Terms' else _algebra_x)
    answer = _algebra_tex(target)
    private = {'answer': answer, 'answer_mathjax': mathjax(answer), 'solution': sections(question, formula, reason, steps, answer), 'display_type': question_type, 'mcq_options': [{'value': letter, 'mathjax': mathjax(_algebra_tex(item)), 'label': _algebra_tex(item)} for letter, item in zip('ABCDEF', choices)], 'correct_choice': 'ABCDEF'[next(i for i, item in enumerate(choices) if simplify(item - target) == 0)]}
    prompt = 'Select the correct answer from the dropdown:' if question_type == 'dropdown' else instruction
    return question, prompt, 'mcq', 0, private, hint

_algebra_recent_values = {}

def _algebra_generate(level, skill, question_type=None, topic='Algebraic Expressions'):
    if topic != 'Algebraic Expressions' or skill not in _algebra_TOPICS:
        raise ValueError('Unsupported Grade 9 Algebraic Expressions topic or subtopic.')
    if level not in ('foundation', 'advanced') or question_type not in (None, 'mcq', 'text', 'true_false', 'dropdown'):
        raise ValueError('Unsupported question type or level.')
    mode = _algebra_mode(skill, level)
    if question_type in ('mcq', 'dropdown', 'true_false'):
        return _algebra_selections(skill, mode, level, question_type)
    q, instruction, value, formula, reason, steps, hint = _algebra_numeric_task(skill, mode, level)
    answer = str(value)
    private = {'answer': answer, 'answer_mathjax': mathjax(answer), 'solution': sections(q, formula, reason, steps, answer)}
    return q, instruction, 'integer', value, private, hint

_DISPLAY_GROUPS = {
    'Integers': {
        'Properties of Integers': ['Properties of Integers'],
        'Operations with Integers': ['Addition and Subtraction', 'Multiplication and Division'],
        'Combined and Exam-Style Calculations': ['Combined Operations', 'Exam-Style Calculations'],
        'Powers and Roots': ['Powers and Roots'],
        'Missing Values and Equations': ['Missing Values and Equations'],
        'Solving Problems with Integers': ['Solving Problems with Integers'],
    },
    'Exponents': {
        'Exponential Notation and Comparing Powers': ['Writing Numbers in Exponential Form', 'Comparing and Ordering Powers'],
        'Laws and Negative Exponents': ['Laws of Exponents', 'Zero and Negative Exponents'],
        'Calculations with Exponents': ['Calculations with Exponents'],
        'Scientific Notation': ['Scientific Notation'],
        'Solving Exponential Equations': ['Solving Exponential Equations'],
        'Solving Problems with Exponents': ['Solving Problems with Exponents'],
    },
    'Algebraic Expressions': {
        'Algebraic Language and Properties': ['Algebraic Language', 'Properties of Operations'],
        'Like Terms and Equivalent Expressions': ['Combining Like Terms', 'Equivalent Algebraic Expressions'],
        'Multiplication and Binomial Products': ['Multiplication of Algebraic Expressions', 'Products and Squares of Binomials'],
        'Dividing Polynomials': ['Dividing Polynomials by Integers and Monomials'],
        'Substitution into Algebraic Expressions': ['Substitution into Algebraic Expressions'],
        'Squares, Cubes and Roots of Monomials': ['Squares, Cubes and Roots of Monomials'],
        'Exam-Style Mixed Algebra': ['Exam-Style Mixed Algebra'],
    },
    'Functions and Relationships': {
        'Tables of Values': ['Tables of Values'],
        'Flow Diagrams': ['Flow Diagrams'],
    },
}
TOPICS = {topic: list(grouped) for topic, grouped in _DISPLAY_GROUPS.items()}
_DISPLAY_LOCK = Lock()
_DISPLAY_DECKS = {}

def _select_subtopic(topic, skill, level):
    key = (topic, skill, level)
    with _DISPLAY_LOCK:
        if not _DISPLAY_DECKS.get(key):
            _DISPLAY_DECKS[key] = list(_DISPLAY_GROUPS[topic][skill])
            shuffle(_DISPLAY_DECKS[key])
        return _DISPLAY_DECKS[key].pop()

FAMILIES = {
 'Properties of Integers': {
   'foundation':['additive_inverse','zero_identity','multiplicative_identity','commutative_add','associative_add','distributive','subtract_negative'],
   'advanced':['missing_property','distributive_missing','inverse_nested','property_counterexample','factor_distribute','inverse_equation','zero_product']},
 'Addition and Subtraction': {
   'foundation':['add_opposites','subtract_negative','mixed_three','inverse_distance','negative_sum','difference_of_negatives'],
   'advanced':['nested_subtraction','missing_addend','missing_subtrahend','difference_compare','balanced_sum','bracketed_sum','sign_reversal']},
 'Multiplication and Division': {
   'foundation':['negative_product','two_negatives','negative_quotient','repeated_addition','sign_count','missing_factor'],
   'advanced':['product_quotient','missing_divisor','sign_chain','equal_products','multi_factor','reverse_product']},
 'Combined Operations': {
   'foundation':['multiply_then_add','bracket_then_multiply','divide_then_subtract','distribute_negatives','zero_bracket','negative_brackets','exam_distribute_negative','exam_signed_product','exam_nested_mix'],
   'advanced':['double_bracket','mixed_quotients','product_sum','multiple_operations','nested_bodmas','distribute_compare','exam_fraction_product','exam_fraction_bracket','exam_division_power']},
 'Powers and Roots': {
   'foundation':['negative_square','square_negative','cube_negative','square_root_difference','cube_root','sum_of_powers','exam_square_scope','exam_roots_nested'],
   'advanced':['opposite_squares','powers_roots_mix','negative_of_power','cube_root_expression','zero_exponent_context','nested_powers','exam_root_product','exam_roots_fraction','exam_powers_order']},
 'Missing Values and Equations': {
   'foundation':['addition_equation','subtraction_equation','multiplication_equation','divide_equation','inverse_equation'],
   'advanced':['two_step_equation','bracket_equation','both_sides','negative_coefficient','difference_equation','reverse_BODMAS']},
 'Exam-Style Calculations': {
   'foundation': ['exam_distribute_negative','exam_signed_product','exam_nested_mix','exam_square_scope','exam_roots_nested','exam_root_product'],
   'advanced': ['exam_fraction_product','exam_fraction_bracket','exam_division_power','exam_roots_fraction','exam_powers_order','exam_negative_brackets'],
 },
 'Solving Problems with Integers': {
   'foundation':['age_years_ago','age_years_ahead','shop_change','shop_return','shop_shortfall','stock_delivery','stock_sales','stock_returns','savings_goal','debt_payment','bank_balance','classroom_attendance','sweets_shared','test_correction','sports_points','match_goal_difference','friend_money','lunch_balance','library_overdue','bus_passengers','market_profit','phone_credit'],
   'advanced':['age_three_people','age_difference_future','budget_multiple_items','shop_refund_debt','shop_target_sales','stock_reverse','stock_damaged','stock_warehouse_transfer','savings_reverse','debt_sequence','bank_fee_balance','marks_recheck','quiz_team_results','sweets_trading','classroom_groups','sports_signed_scoring','league_points','class_fund_difference','gift_cost_sharing','test_marks_reverse','event_ticket_balance','small_business_profit','inventory_stocktake','multi_person_gifts']},
}
_lock=Lock()
_decks={}

def _mode(skill, level):
    key=(skill,level)
    with _lock:
        if not _decks.get(key):
            values=list(FAMILIES[skill][level]); shuffle(values); _decks[key]=values
        return _decks[key].pop()

def _signed(n):
    return f'({n})' if n < 0 else str(n)

def _math(q, result, rationale, working, rule='None.', instruction='Calculate:', hint='Apply the sign rules and the order of operations.'):
                                                                              
    return q, instruction, int(result), rule, rationale, working, hint


def _exam_build(mode):
                                                                                      



       
    a=randint(3,12)
    b=randint(2,9)
    c=randint(2,7)
    instruction='Without using a calculator, calculate:'
    hint='Identify the first operation using BODMAS. Pay attention to negative signs and brackets.'
    rule=r'\text{BODMAS and the integer sign rules}'

    def done(q, answer, reason, steps, formula=rule, extra_hint=hint):
        return _math(q, answer, reason, steps, formula, instruction, extra_hint)

    if mode=='exam_distribute_negative':
                                                                                 
        factor=randint(4,18)
        left=-randint(12,45)
        right=randint(5,18)
        ans=factor*(left+right)
        q=rf'{factor}({left}+{right})'
        return done(q,ans,'Use the distributive property or simplify inside the brackets first.',[
            'Multiply the number outside the brackets by each term.',
            mathjax(rf'{factor}({left}+{right})=({factor*left})+{factor*right}'),
            'Add the signed products.',mathjax(rf'={ans}')],
            r'a(b+c)=ab+ac')

    if mode=='exam_signed_product':
        first=-a; second=-b
        ans=-(a*b)
        q=rf'-({first})\times({second})'
        return done(q,ans,'The negative sign outside the first bracket reverses its sign. A positive multiplied by a negative is negative.',[
            'Simplify the negative of a negative integer.', mathjax(rf'-({first})={a}'),
            'Multiply using the integer sign rule.', mathjax(rf'{a}\times({second})={ans}')],
            r'-(-a)=a\quad\text{and}\quad (+a)(-b)=-ab')

    if mode=='exam_nested_mix':
        factor=-randint(2,8)
        inner=-randint(3,16)
        added=randint(1,11)
        outer=randint(4,20)
        product=factor*(inner+added)
        ans=product+outer
        q=rf'{factor}({inner}+{added})+{outer}'
        return done(q,ans,'Calculate the bracket, multiply by the signed factor and then add.',[
            'Simplify inside the brackets.',mathjax(rf'{inner}+{added}={inner+added}'),
            'Multiply.',mathjax(rf'{factor}\times({inner+added})={product}'),
            'Add the remaining term.',mathjax(rf'{product}+{outer}={ans}')])

    if mode=='exam_square_scope':
                                                                    
        ans=-(a*a)+b*b
        q=rf'-(-{a})^2+(-{b})^2'
        return done(q,ans,'Square the negative bases first, then apply the subtraction sign outside the first square.',[
            'Evaluate each square.',mathjax(rf'(-{a})^2={a*a}\qquad(-{b})^2={b*b}'),
            'Apply the leading minus sign and combine.',mathjax(rf'-{a*a}+{b*b}={ans}')],
            r'(-a)^2=a^2\quad\text{but}\quad -(-a)^2=-a^2')

    if mode=='exam_roots_nested':
        m=randint(2,11); n=randint(2,7)
        ans=m+n
        q=rf'\sqrt{{{m*m}}}-\sqrt[3]{{{-n*n*n}}}'
        return done(q,ans,'Evaluate the principal square root and the signed cube root before subtracting.',[
            'Find each root.',mathjax(rf'\sqrt{{{m*m}}}={m}\qquad\sqrt[3]{{{-n*n*n}}}=-{n}'),
            'Subtract the negative cube root.',mathjax(rf'{m}-(-{n})={ans}')],
            r'\sqrt{a^2}=|a|\quad\text{and}\quad\sqrt[3]{(-b)^3}=-b')

    if mode=='exam_root_product':
        m=randint(5,13); n=randint(2,5); t=randint(2,6)
        ans=m-n*t
        q=rf'\sqrt{{{m*m}}}-\sqrt{{{n*n}}}\times\sqrt[3]{{{t*t*t}}}'
        return done(q,ans,'Evaluate the roots, multiply, then subtract in BODMAS order.',[
            'Evaluate the roots.',mathjax(rf'\sqrt{{{m*m}}}={m},\ \sqrt{{{n*n}}}={n},\ \sqrt[3]{{{t*t*t}}}={t}'),
            'Multiply before subtracting.',mathjax(rf'{m}-{n}\times{t}={m}-{n*t}={ans}')])

    if mode=='exam_fraction_product':
        den=randint(3,8); quotient=randint(-7,-2)
        numerator=den*quotient
        factor=-randint(2,6)
        coefficient=-randint(2,5)
        inside=randint(2,8)
        correction=numerator-coefficient*inside
                                                                          
        q=rf'\dfrac{{{coefficient}({inside})+({correction})}}{{{den+4}+(-4)}}\times({factor})'
        ans=quotient*factor
        return done(q,ans,'Calculate the numerator and denominator separately, simplify the fraction, then multiply.',[
            'Evaluate the numerator.',mathjax(rf'{coefficient}\times{inside}+({correction})={numerator}'),
            'Evaluate the denominator.',mathjax(rf'{den+4}+(-4)={den}'),
            'Divide, then multiply.',mathjax(rf'\dfrac{{{numerator}}}{{{den}}}\times({factor})=({quotient})\times({factor})={ans}')])

    if mode=='exam_fraction_bracket':
        den=randint(2,8)
        quotient=randint(2,9)
        factor=-randint(2,7)
        numerator=den*quotient
        x=randint(3,10)
        y=numerator-x
        sign = f'+{y}' if y >= 0 else str(y)
        q=rf'\dfrac{{({x}{sign})}}{{{den+3}-3}}\times({factor})'
        ans=quotient*factor
        return done(q,ans,'Evaluate each bracket, divide the numerator by the denominator and apply the negative multiplier.',[
            'Simplify the numerator and denominator.', mathjax(rf'{x}+{y}={numerator}\qquad {den+3}-3={den}'),
            'Calculate the quotient.',mathjax(rf'\dfrac{{{numerator}}}{{{den}}}={quotient}'),
            'Multiply by the negative factor.',mathjax(rf'{quotient}\times({factor})={ans}')])

    if mode=='exam_division_power':
        num=randint(2,8)
        den=randint(2,6)
        power=num*den
        k=randint(2,5)
        ans=-num+k*k
        q=rf'\dfrac{{-({power})}}{{{den}}}+(-{k})^2'
        return done(q,ans,'Calculate division and the square separately, then add.',[
            'Divide the negative number by the positive number.',mathjax(rf'\dfrac{{-{power}}}{{{den}}}=-{num}'),
            'Square the negative integer.',mathjax(rf'(-{k})^2={k*k}'),
            'Add the results.',mathjax(rf'-{num}+{k*k}={ans}')])

    if mode=='exam_roots_fraction':
        root=randint(3,11)
        den=randint(2,7)
        cube=randint(2,7)
        square1=root*root*den
        ans=root+cube
        q=rf'\sqrt{{\dfrac{{{square1}}}{{{den}}}}}-\sqrt[3]{{{-cube*cube*cube}}}'
        return done(q,ans,'Divide inside the square root, evaluate both roots, and subtract the negative cube root.',[
            'Simplify the fraction under the square root.',mathjax(rf'\dfrac{{{square1}}}{{{den}}}={root*root}'),
            'Evaluate the square and cube roots.',mathjax(rf'\sqrt{{{root*root}}}={root}\qquad\sqrt[3]{{{-cube*cube*cube}}}=-{cube}'),
            'Subtract the negative.',mathjax(rf'{root}-(-{cube})={ans}')])

    if mode=='exam_powers_order':
        square=randint(2,6); cube=randint(2,4); root=randint(3,10)
        ans=root+square*square-cube*cube*cube
        q=rf'\sqrt{{{root*root}}}+{square}^2-{cube}^3'
        return done(q,ans,'Calculate the square root and powers before combining the terms.',[
            'Evaluate the root and powers.',mathjax(rf'\sqrt{{{root*root}}}={root},\quad {square}^2={square*square},\quad {cube}^3={cube*cube*cube}'),
            'Add and subtract.',mathjax(rf'{root}+{square*square}-{cube*cube*cube}={ans}')])

    if mode=='exam_negative_brackets':
        m=randint(3,8); n=randint(3,9); k=randint(2,7)
        first=m*(-n+k)
        second=-n*(-m)
        ans=first-second
        q=rf'{m}((-{n})+{k})-(-{n})\times(-{m})'
        return done(q,ans,'First simplify the bracket and multiply. Then subtract the product of two negative numbers.',[
            'Simplify the bracket.',mathjax(rf'(-{n})+{k}={-n+k}'),
            'Multiply each part.',mathjax(rf'{m}\times({-n+k})={first}\qquad(-{n})(-{m})={second}'),
            'Subtract the two results.',mathjax(rf'{first}-{second}={ans}')])

    raise ValueError(f'Unknown exam-style question structure: {mode}')

def _word_problem(mode, level):
                                                                                       
    def story(lines, answer, reason, calculations, hint, formula='None.'):
                                                                                                
        q = r'\begin{array}{l}' + r'\\'.join(r'\text{' + line + '}' for line in lines) + r'\end{array}'
        steps = []
        for description, expression in calculations:
            steps.extend([description, mathjax(expression)])
        return _math(q, answer, reason, steps, formula,
                     'Solve the word problem:', hint)

    a=randint(4,17); b=randint(2,10); c=randint(2,8)

    if mode=='age_years_ago':
        age=randint(13,17); years=randint(3,9)
        return story([f'A learner is {age} years old today.',f'How old was the learner {years} years ago?'],age-years,
            'Move backwards on the age timeline by subtracting the number of years.',
            [('Subtract the years that have passed.',rf'{age}-{years}={age-years}')],
            'A past age is less than the present age.')
    if mode=='age_years_ahead':
        age=randint(12,17); target=randint(age+3,24)
        return story([f'Tumi is {age} years old.',f'How many years until Tumi turns {target}?'],target-age,
            'Find the difference between the future age and present age.',
            [('Subtract the current age from the target age.',rf'{target}-{age}={target-age}')],
            'Count forwards from the present age to the target.')
    if mode=='shop_change':
        price=randint(24,89); paid=price+randint(11,58)
        return story([f'A customer buys a notebook for R{price} and pays R{paid}.', 'How much change should the customer receive?'],paid-price,
            'Change is the amount paid minus the cost of the item.',
            [('Subtract the price from the money paid.',rf'{paid}-{price}={paid-price}')],
            'The change must be less than the amount paid.')
    if mode=='shop_return':
        initial=randint(34,98); cost=randint(12,30); refund=randint(4,cost-1)
        return story([f'Zanele has R{initial}. She spends R{cost} at a shop.',f'The shop refunds R{refund}. How much money does she have?'],initial-cost+refund,
            'A purchase decreases money while a refund increases it.',
            [('Subtract the purchase.',rf'{initial}-{cost}={initial-cost}'),('Add the refund.',rf'{initial-cost}+{refund}={initial-cost+refund}')],
            'Represent spending as negative and a refund as positive.')
    if mode=='shop_shortfall':
        cash=randint(28,80); cost=cash+randint(8,35)
        return story([f'Karabo has R{cash}, but a pair of shoes costs R{cost}.', 'How much more money does Karabo need?'],cost-cash,
            'A shortfall is the amount still needed to reach the price.',
            [('Subtract available cash from the price.',rf'{cost}-{cash}={cost-cash}')],
            'Compare what is needed with what is available.')
    if mode=='stock_delivery':
        stock=randint(25,86); boxes=randint(2,6); per=randint(4,11)
        return story([f'A shop has {stock} juice bottles.',f'It receives {boxes} boxes with {per} bottles each. Find the new stock.'],stock+boxes*per,
            'First find how many bottles arrive, then add them to the stock.',
            [('Find the number of bottles delivered.',rf'{boxes}\times{per}={boxes*per}'),('Add the delivery to the existing stock.',rf'{stock}+{boxes*per}={stock+boxes*per}')],
            'Multiply boxes by bottles per box before adding.')
    if mode=='stock_sales':
        stock=randint(65,145); sold=randint(12,stock-10)
        return story([f'A market stall begins with {stock} oranges.',f'{sold} oranges are sold. How many remain?'],stock-sold,
            'Items sold are removed from the starting quantity.',
            [('Subtract the items sold.',rf'{stock}-{sold}={stock-sold}')],
            'The number remaining is less than the starting stock.')
    if mode=='stock_returns':
        sold=randint(25,65); ret=randint(4,15)
        return story([f'A shop sells {sold} shirts.',f'{ret} are returned. How many net shirts were sold?'],sold-ret,
            'Returns cancel some of the sales, so subtract the returns.',
            [('Find the net number of sales.',rf'{sold}-{ret}={sold-ret}')],
            'Net sales count only items not returned.')
    if mode=='savings_goal':
        current=randint(45,130); goal=current+randint(35,100)
        return story([f'Sipho has saved R{current} for a bicycle.',f'The target is R{goal}. How much more must Sipho save?'],goal-current,
            'The savings gap is the difference between the target and the amount saved.',
            [('Subtract the amount already saved.',rf'{goal}-{current}={goal-current}')],
            'Find the amount needed to reach the target.')
    if mode=='debt_payment':
        debt=randint(30,95); payment=randint(8,debt-4)
        return story([f'An account is R{debt} in debt.',f'R{payment} is paid towards the debt. Give the new signed balance.'], -debt+payment,
            'A debt is represented by a negative balance. A payment raises that balance.',
            [('Represent the debt and payment using integers.',rf'(-{debt})+{payment}={-debt+payment}')],
            'Start at a negative amount and move towards zero.')
    if mode=='bank_balance':
        balance=-randint(12,65); deposit=randint(5,110)
        return story([f'A bank account balance is R{balance}.',f'R{deposit} is deposited. Find the new signed balance.'],balance+deposit,
            'A deposit is a positive change to the existing negative balance.',
            [('Add the deposit to the signed balance.',rf'({balance})+{deposit}={balance+deposit}')],
            'Depositing money increases the account balance.')
    if mode=='lift_floors':
        floor=-randint(1,5); up=randint(2,12)
        return story([f'A lift is on parking level {floor}.',f'It rises {up} floors. On which signed floor does it stop?'],floor+up,
            'Floors below ground are negative, and going up adds a positive number.',
            [('Add the number of floors travelled upwards.',rf'({floor})+{up}={floor+up}')],
            'The ground floor is 0; basements have negative numbers.')
    if mode=='temperature_change':
        first=-randint(4,13); rise=randint(3,18)
        return story([f'At dawn the temperature is {first} degrees Celsius.',f'It rises by {rise} degrees. What is the new temperature?'],first+rise,
            'A rise moves up the number line from the starting temperature.',
            [('Add the temperature increase.',rf'({first})+{rise}={first+rise}')],
            'An increase is added even if the starting value is negative.')
    if mode=='temperature_difference':
        low=-randint(5,16); high=randint(4,23)
        return story([f'The lowest temperature is {low} degrees Celsius.',f'The highest is {high} degrees. Find the total temperature range.'],high-low,
            'The range is the maximum minus the minimum temperature.',
            [('Subtract the negative minimum.',rf'{high}-({low})={high}+{-low}={high-low}')],
            'Subtracting a negative is the same as adding its opposite.')
    if mode=='sports_points':
        correct=randint(4,14); points=randint(2,5); penalty=randint(3,10)
        return story([f'A game awards {points} points per correct answer.',f'Nomsa gets {correct} correct answers and loses {penalty} points. Find her score.'],points*correct-penalty,
            'The earned points are positive and the penalty is subtracted.',
            [('Calculate the earned points.',rf'{points}\times{correct}={points*correct}'),('Subtract the penalty.',rf'{points*correct}-{penalty}={points*correct-penalty}')],
            'Find points earned before subtracting the penalty.')
    if mode=='match_goal_difference':
        scored=randint(2,8); conceded=randint(1,10)
        return story([f'A football team scores {scored} goals and concedes {conceded}.', 'What is its signed goal difference?'],scored-conceded,
            'Goal difference is the number scored minus the number conceded.',
            [('Calculate the signed difference.',rf'{scored}-{conceded}={scored-conceded}')],
            'The result may be negative if more goals are conceded.')
    if mode=='depth_change':
        depth=-randint(12,40); rises=randint(2,10)
        return story([f'A submarine is at {depth} metres relative to sea level.',f'It rises {rises} metres. What is its new signed height?'],depth+rises,
            'Positions below sea level are negative. A rise makes the height larger.',
            [('Add the rise to the signed height.',rf'({depth})+{rises}={depth+rises}')],
            'A rise moves the submarine closer to zero.')
    if mode=='height_difference':
        below=-randint(10,60); above=randint(5,100)
        return story([f'A cave floor is {below} metres relative to sea level.',f'A nearby lookout is at +{above} metres. Find the vertical distance.'],above-below,
            'The distance between heights is the higher position minus the lower.',
            [('Subtract the negative height.',rf'{above}-({below})={above}+{-below}={above-below}')],
            'The two positions lie on opposite sides of sea level.')
    if mode=='library_overdue':
        late=randint(3,11); fine=randint(2,9)
        return story([f'A library charges R{fine} for each late day.',f'A book is {late} days late. Find the signed change to the learner balance.'], -late*fine,
            'A fine decreases the learner account balance.',
            [('Multiply days by the daily fine.',rf'{late}\times{fine}={late*fine}'),('Represent the charge as a negative change.',rf'-({late*fine})={-late*fine}')],
            'A charge is money owed rather than money received.')
    if mode=='bus_passengers':
        passengers=randint(20,48); leave=randint(4,12); board=randint(5,15)
        return story([f'A bus has {passengers} passengers. {leave} get off and {board} get on.', 'How many passengers are on the bus now?'],passengers-leave+board,
            'Subtract passengers leaving and add passengers boarding.',
            [('Remove passengers who get off.',rf'{passengers}-{leave}={passengers-leave}'),('Add passengers who board.',rf'{passengers-leave}+{board}={passengers-leave+board}')],
            'Getting off is a negative change; getting on is positive.')
    if mode=='market_profit':
        cost=randint(50,180); income=randint(40,200)
        return story([f'A trader spends R{cost} on fruit and earns R{income} from sales.', 'Calculate the signed profit or loss.'],income-cost,
            'Profit or loss equals sales income less costs.',
            [('Subtract the cost from the income.',rf'{income}-{cost}={income-cost}')],
            'A negative result means a loss.')
    if mode=='phone_credit':
        credit=randint(20,75); charge=randint(5,19); topup=randint(5,25)
        return story([f'A phone has R{credit} airtime. R{charge} is used, then R{topup} is added.', 'How much airtime remains?'],credit-charge+topup,
            'Usage reduces the balance, while a top-up increases it.',
            [('Subtract the airtime used.',rf'{credit}-{charge}={credit-charge}'),('Add the top-up.',rf'{credit-charge}+{topup}={credit-charge+topup}')],
            'Treat usage as negative and top-ups as positive.')

    if mode=='age_three_people':
        mina=randint(11,15); older=randint(2,6); younger=randint(1,4)
        return story([f'Ayanda is {mina} years old. Her brother is {older} years older.',f'Her cousin is {younger} years younger than Ayanda.', 'What is the total of their three ages?'],3*mina+older-younger,
            'Find each age using the given differences, then add all three ages.',
            [('Calculate the brother age.',rf'{mina}+{older}={mina+older}'),('Calculate the cousin age.',rf'{mina}-{younger}={mina-younger}'),('Add all three ages.',rf'{mina}+{mina+older}+{mina-younger}={3*mina+older-younger}')],
            'Older means add years; younger means subtract years.')
    if mode=='age_difference_future':
        first=randint(12,18); gap=randint(3,9); years=randint(2,6)
        return story([f'Zuko is {first} years old. His sister is {gap} years older.',f'How old will his sister be after another {years} years?'],first+gap+years,
            'First find the sister current age, then increase it by the future years.',
            [('Find the current age.',rf'{first}+{gap}={first+gap}'),('Move forward the requested years.',rf'{first+gap}+{years}={first+gap+years}')],
            'Do not confuse an age gap with the passage of time.')
    if mode=='budget_multiple_items':
        cash=randint(125,260); count=randint(2,5); each=randint(12,30); fee=randint(5,15)
        return story([f'A learner has R{cash} to buy {count} books at R{each} each.',f'A delivery fee is R{fee}. How much money is left?'],cash-count*each-fee,
            'Find the total cost of all books and delivery before subtracting from the budget.',
            [('Calculate the books cost.',rf'{count}\times{each}={count*each}'),('Add delivery.',rf'{count*each}+{fee}={count*each+fee}'),('Subtract from the budget.',rf'{cash}-{count*each+fee}={cash-count*each-fee}')],
            'Multiplication comes before subtracting the cost from the budget.')
    if mode=='shop_refund_debt':
        balance=-randint(28,85); refund=randint(12,35); purchase=randint(9,30)
        return story([f'A shopper account begins at R{balance}.',f'A refund of R{refund} arrives, then a purchase of R{purchase} is charged.', 'Find the final signed balance.'],balance+refund-purchase,
            'A refund raises the balance, while a new purchase lowers it.',
            [('Add the refund.',rf'({balance})+{refund}={balance+refund}'),('Subtract the purchase.',rf'({balance+refund})-{purchase}={balance+refund-purchase}')],
            'Choose positive signs for refunds and negative signs for spending.')
    if mode=='shop_target_sales':
        needed=randint(65,130); earned=randint(10,40); days=randint(2,5); daily=randint(8,22)
        return story([f'A stall needs R{needed} to pay a supplier and already has R{earned}.',f'It earns R{daily} a day for {days} days.', 'What is the signed amount above or below the payment?'],earned+days*daily-needed,
            'Add the new earnings to existing money, then subtract the supplier payment.',
            [('Calculate new earnings.',rf'{days}\times{daily}={days*daily}'),('Find available money.',rf'{earned}+{days*daily}={earned+days*daily}'),('Compare with the amount due.',rf'{earned+days*daily}-{needed}={earned+days*daily-needed}')],
            'A negative answer means the stall is still short.')
    if mode=='stock_reverse':
        start=randint(50,130); sold=randint(12,35); arrived=randint(5,25)
        final=start-sold+arrived
        return story([f'A shop ends the day with {final} packets.',f'It sold {sold} packets and received {arrived} during the day.', 'How many packets did it have at the start?'],start,
            'Reverse the daily changes: add what was sold, then subtract what arrived.',
            [('Undo the sales.',rf'{final}+{sold}={final+sold}'),('Undo the delivery.',rf'{final+sold}-{arrived}={start}')],
            'Work backwards from the final stock.')
    if mode=='stock_damaged':
        boxes=randint(4,9); per=randint(8,16); damaged=randint(6,24); sold=randint(5,21)
        return story([f'A warehouse receives {boxes} cartons containing {per} items each.',f'{damaged} items are damaged and {sold} are sold.', 'How many usable items remain?'],boxes*per-damaged-sold,
            'First find total deliveries, then remove damaged and sold items.',
            [('Calculate the delivery total.',rf'{boxes}\times{per}={boxes*per}'),('Remove damaged items.',rf'{boxes*per}-{damaged}={boxes*per-damaged}'),('Subtract sales.',rf'{boxes*per-damaged}-{sold}={boxes*per-damaged-sold}')],
            'Both damage and sales reduce the remaining stock.')
    if mode=='stock_warehouse_transfer':
        left=randint(55,100); right=randint(25,70); moved=randint(12,24)
        return story([f'Store A has {left} boxes and Store B has {right} boxes.',f'{moved} boxes move from A to B.', 'Find the signed difference: Store A stock minus Store B stock.'],(left-moved)-(right+moved),
            'A transfer decreases one store and increases the other by the same amount.',
            [('Calculate Store A remaining stock.',rf'{left}-{moved}={left-moved}'),('Calculate Store B new stock.',rf'{right}+{moved}={right+moved}'),('Find the signed difference.',rf'{left-moved}-{right+moved}={(left-moved)-(right+moved)}')],
            'The total across both shops is unchanged after a transfer.')
    if mode=='savings_reverse':
        start=randint(35,95); weekly=randint(8,18); weeks=randint(3,7)
        total=start+weekly*weeks
        return story([f'After saving R{weekly} each week for {weeks} weeks, a learner has R{total}.', 'How much did the learner have before saving began?'],start,
            'Subtract the total new savings from the final amount.',
            [('Calculate savings during the weeks.',rf'{weekly}\times{weeks}={weekly*weeks}'),('Subtract this from the final amount.',rf'{total}-{weekly*weeks}={start}')],
            'A reverse problem begins with the final amount.')
    if mode=='debt_sequence':
        debt=randint(40,110); payment=randint(18,50); added=randint(11,35)
        return story([f'A person owes R{debt}. They pay R{payment}, then borrow another R{added}.', 'What is the signed final balance?'], -debt+payment-added,
            'The initial debt and new borrowing are negative; paying debt is positive.',
            [('Begin with the negative debt.',rf'-{debt}+{payment}={-debt+payment}'),('Subtract the new loan.',rf'({-debt+payment})-{added}={-debt+payment-added}')],
            'Paying debt increases a negative balance; borrowing decreases it.')
    if mode=='bank_fee_balance':
        balance=randint(-45,100); income=randint(25,75); fee=randint(5,18); transfer=randint(20,65)
        return story([f'A bank account starts at R{balance} and receives R{income}.',f'The bank charges R{fee}; then R{transfer} is transferred out.', 'What is the final signed balance?'],balance+income-fee-transfer,
            'Money coming in is added, and both the fee and transfer are subtracted.',
            [('Add the deposit.',rf'({balance})+{income}={balance+income}'),('Deduct the bank fee.',rf'{balance+income}-{fee}={balance+income-fee}'),('Deduct the transfer.',rf'({balance+income-fee})-{transfer}={balance+income-fee-transfer}')],
            'Use a positive sign for deposits and negative for deductions.')
    if mode=='lift_reverse':
        start=randint(-4,7); down=randint(5,12); final=start-down
        return story([f'A lift goes down {down} floors and stops on floor {final}.', 'Which floor did it start on?'],start,
            'Undo a downward movement by adding the number of floors descended.',
            [('Work backwards from the final floor.',rf'({final})+{down}={start}')],
            'The starting floor must be higher than the final floor.')
    if mode=='lift_multi_stage':
        start=-randint(2,5); up=randint(7,12); down=randint(2,9)
        return story([f'A lift begins on floor {start}, rises {up} floors, then falls {down}.', 'On which signed floor does it finish?'],start+up-down,
            'Upward travel adds floors and downward travel subtracts floors.',
            [('Move upwards.',rf'({start})+{up}={start+up}'),('Then move downwards.',rf'({start+up})-{down}={start+up-down}')],
            'Follow the movements in order.')
    if mode=='temperature_reverse':
        begin=-randint(7,20); fall=randint(3,13); final=begin-fall
        return story([f'The temperature falls {fall} degrees Celsius and ends at {final}.', 'What was the temperature before the fall?'],begin,
            'Reverse the fall by adding its size to the final temperature.',
            [('Undo the negative change.',rf'({final})+{fall}={begin}')],
            'Work backwards from the ending temperature.')
    if mode=='temperature_change_combination':
        start=-randint(4,19); rise=randint(5,18); fall=randint(3,12)
        return story([f'At midnight it is {start} degrees Celsius.',f'The temperature rises {rise} degrees, then falls {fall} degrees.', 'Find the final signed temperature.'],start+rise-fall,
            'An increase is added and a decrease is subtracted.',
            [('Calculate the rise.',rf'({start})+{rise}={start+rise}'),('Then calculate the fall.',rf'({start+rise})-{fall}={start+rise-fall}')],
            'An initial negative temperature must retain its sign.')
    if mode=='sports_signed_scoring':
        wins=randint(4,9); winpts=randint(3,6); mistakes=randint(2,5); penalty=randint(2,4)
        return story([f'A maths contest awards {winpts} points for a correct answer.',f'It deducts {penalty} for an error. A learner has {wins} correct and {mistakes} incorrect.', 'What is the final score?'],wins*winpts-mistakes*penalty,
            'Earned points are positive and penalties are negative.',
            [('Calculate earned points.',rf'{wins}\times{winpts}={wins*winpts}'),('Calculate total deductions.',rf'{mistakes}\times{penalty}={mistakes*penalty}'),('Combine them.',rf'{wins*winpts}-{mistakes*penalty}={wins*winpts-mistakes*penalty}')],
            'Multiply each number of answers by its points value first.')
    if mode=='league_points':
        wins=randint(3,9); draws=randint(1,5); penalties=randint(2,8)
        return story([f'A club wins {wins} matches worth 3 points each and draws {draws} matches.',f'Each draw earns 1 point. The club loses {penalties} penalty points.', 'Calculate the league points total.'],3*wins+draws-penalties,
            'Add points for wins and draws, then subtract the points penalty.',
            [('Points for wins.',rf'3\times{wins}={3*wins}'),('Add the points from draws.',rf'{3*wins}+{draws}={3*wins+draws}'),('Subtract the penalty.',rf'{3*wins+draws}-{penalties}={3*wins+draws-penalties}')],
            'Wins and draws earn different numbers of points.')
    if mode=='depth_comparison':
        deep=-randint(25,50); shallow=-randint(5,20)
        return story([f'A diver is at {deep} m and another at {shallow} m.', 'How many metres apart are they vertically?'],abs(deep-shallow),
            'Vertical distance is the positive difference between the two signed heights.',
            [('Subtract the depths.',rf'({shallow})-({deep})={shallow-deep}')],
            'Compare their positions on the number line.')
    if mode=='sea_level_round_trip':
        start=-randint(10,30); down=randint(8,19); up=randint(16,39)
        return story([f'A research robot begins at {start} m, dives {down} m, then rises {up} m.', 'Give its final signed height relative to sea level.'],start-down+up,
            'A dive is a negative change and a rise is a positive change.',
            [('Calculate the dive.',rf'({start})-{down}={start-down}'),('Add the rise.',rf'({start-down})+{up}={start-down+up}')],
            'Keep track of whether the robot is above or below zero.')
    if mode=='distance_reverse':
        position=-randint(5,25); backward=randint(10,30); forward=randint(5,20)
        final=position-backward+forward
        return story([f'After moving {backward} steps left and {forward} steps right,',f'a person stands at position {final} on a number line.', 'What was the starting signed position?'],position,
            'Undo the last movement first, then undo the earlier movement.',
            [('Undo the movement right.',rf'({final})-{forward}={final-forward}'),('Undo the movement left.',rf'({final-forward})+{backward}={position}')],
            'Reverse changes using opposite signs and reverse order.')
    if mode=='event_ticket_balance':
        tickets=randint(14,28); price=randint(12,25); costs=randint(250,490)
        return story([f'A school concert sells {tickets} tickets at R{price} each.',f'Its expenses are R{costs}. Calculate the signed profit or loss.'],tickets*price-costs,
            'Find all ticket income and subtract the expenses.',
            [('Calculate ticket revenue.',rf'{tickets}\times{price}={tickets*price}'),('Subtract total expenses.',rf'{tickets*price}-{costs}={tickets*price-costs}')],
            'If expenses exceed revenue, the result must be negative.')
    if mode=='small_business_profit':
        bought=randint(7,15); cost=randint(8,17); sold=randint(4,bought); saleprice=randint(13,27)
        return story([f'A seller buys {bought} items at R{cost} each.',f'They sell {sold} items for R{saleprice} each. Find signed cash profit or loss.'],sold*saleprice-bought*cost,
            'Count all purchase costs and compare them with sales revenue so far.',
            [('Calculate the full purchase cost.',rf'{bought}\times{cost}={bought*cost}'),('Calculate sales revenue.',rf'{sold}\times{saleprice}={sold*saleprice}'),('Find the difference.',rf'{sold*saleprice}-{bought*cost}={sold*saleprice-bought*cost}')],
            'This asks about cash profit so far, not the value of unsold goods.')
    if mode=='inventory_stocktake':
        listed=randint(65,140); found=listed+randint(-22,14)
        return story([f'A shop records {listed} items on its stock list, but counts {found} items.', 'Calculate the signed stock adjustment needed.'],found-listed,
            'An adjustment is the physical stock minus the recorded stock.',
            [('Find the stock difference.',rf'{found}-{listed}={found-listed}')],
            'A negative adjustment means fewer items than recorded.')
    if mode=='multi_person_gifts':
        first=randint(20,65); second=randint(15,45); spend=randint(30,100)
        return story([f'Lerato contributes R{first} and her friend contributes R{second} for a gift.',f'They spend R{spend}. Find the signed money left or still needed.'],first+second-spend,
            'Add both contributions, then subtract the amount spent.',
            [('Combine the contributions.',rf'{first}+{second}={first+second}'),('Subtract the cost.',rf'{first+second}-{spend}={first+second-spend}')],
            'A negative amount means their contributions were not enough.')
    if mode=='classroom_attendance':
        first=choice(['Linda','Lerato','Amina','Ayanda','Thabo','Neo'])
        boys=randint(9,19); girls=randint(11,22); absent=randint(2,min(7,boys+girls-1))
        return story([f'{first} counts {boys} boys and {girls} girls in a Grade 9 classroom.',f'On Monday, {absent} learners are absent. How many learners are present?'],boys+girls-absent,
            'Add the two groups, then remove the learners who are absent.',
            [('Find the total class size.',rf'{boys}+{girls}={boys+girls}'),('Subtract those absent.',rf'{boys+girls}-{absent}={boys+girls-absent}')],
            'Absent learners are counted in the class but are not present.')
    if mode=='sweets_shared':
        first=choice(['Linda','Nomsa','Lebo','Amina','Sibusiso','Tumi']); packets=randint(2,5); per=randint(6,12); given=randint(4,packets*per-2)
        return story([f'{first} buys {packets} packets of sweets, with {per} sweets in each packet.',f'{first} gives {given} sweets to friends. How many sweets remain?'],packets*per-given,
            'Find the number of sweets purchased before subtracting those shared.',
            [('Calculate all the sweets.',rf'{packets}\times{per}={packets*per}'),('Subtract the sweets given away.',rf'{packets*per}-{given}={packets*per-given}')],
            'Multiply the number of packets by sweets per packet first.')
    if mode=='test_correction':
        name=choice(['Linda','Thabo','Amina','Lerato','Kabelo','Nandi']); mark=randint(30,64); gained=randint(2,11); lost=randint(1,5)
        return story([f'{name} initially scores {mark} marks on a Mathematics test.',f'A recheck adds {gained} marks, but {lost} marks are deducted for an incorrect answer. Calculate the revised mark.'],mark+gained-lost,
            'Add the marks awarded after rechecking, then subtract the deduction.',
            [('Add the extra marks.',rf'{mark}+{gained}={mark+gained}'),('Subtract the deduction.',rf'{mark+gained}-{lost}={mark+gained-lost}')],
            'An awarded mark is positive; a deduction is negative.')
    if mode=='friend_money':
        first=choice(['Linda','Amina','Karabo','Lerato','Tumi']); second=choice(['Thabo','Kabelo','Sipho','Neo','Sibusiso']); money=randint(22,75); loan=randint(8,20); repaid=randint(3,loan-1)
        return story([f'{first} has R{money} and lends R{loan} to {second}.',f'{second} repays R{repaid}. How much money does {first} now have?'],money-loan+repaid,
            'Lending lowers the available money; repayment raises it.',
            [('Subtract the amount lent.',rf'{money}-{loan}={money-loan}'),('Add the repayment.',rf'{money-loan}+{repaid}={money-loan+repaid}')],
            'Treat money lent as a decrease and money repaid as an increase.')
    if mode=='lunch_balance':
        name=choice(['Mpho','Linda','Zanele','Amina','Tumi','Tshepo']); balance=randint(35,90); snack=randint(12,24); drink=randint(7,14); topup=randint(10,28)
        return story([f'{name} has R{balance} on a school tuck-shop card.',f'A snack costs R{snack} and a drink costs R{drink}. After buying both, {name} loads another R{topup} onto the card. Calculate the new balance.'],balance-snack-drink+topup,
            'Subtract both purchases from the initial balance, then add the top-up.',
            [('Find the total cost.',rf'{snack}+{drink}={snack+drink}'),('Deduct the purchases.',rf'{balance}-{snack+drink}={balance-snack-drink}'),('Add the top-up.',rf'{balance-snack-drink}+{topup}={balance-snack-drink+topup}')],
            'Spending decreases the balance; loading money increases it.')
    if mode=='marks_recheck':
        name=choice(['Linda','Mpho','Amina','Thabo','Nandi']); initial=randint(36,75); extra=randint(4,12); penalty=randint(2,8); final=initial+extra-penalty
        return story([f'After a test recheck, {name} has {final} marks.',f'The teacher added {extra} marks but deducted {penalty} marks. How many marks did {name} have before the recheck?'],initial,
            'Undo the deduction and the extra marks to find the original total.',
            [('Undo the deduction.',rf'{final}+{penalty}={final+penalty}'),('Remove the extra marks.',rf'{final+penalty}-{extra}={initial}')],
            'Work backwards from the revised mark.')
    if mode=='quiz_team_results':
        team=choice(['the Blue team','the Green team','Linda and her friends','the Grade 9A team','the school quiz team']); correct=randint(5,12); wrong=randint(2,7); good=randint(3,6); bad=randint(2,4); bonus=randint(3,12)
        return story([f'In a school quiz, {team} earns {good} points for each correct answer and loses {bad} points for each wrong answer.',f'They get {correct} correct and {wrong} wrong, and earn {bonus} bonus points. Calculate their final score.'],correct*good-wrong*bad+bonus,
            'Combine the earned points, penalties and bonus marks.',
            [('Find the positive points.',rf'{correct}\times{good}={correct*good}'),('Find points lost.',rf'{wrong}\times{bad}={wrong*bad}'),('Combine all points.',rf'{correct*good}-{wrong*bad}+{bonus}={correct*good-wrong*bad+bonus}')],
            'Wrong answers reduce the score; bonus points increase it.')
    if mode=='sweets_trading':
        name=choice(['Lerato','Linda','Amina','Sanele','Thabo']); packet=randint(3,7); per=randint(5,11); share=randint(6,18); exchange=randint(4,14)
        return story([f'{name} has {packet} packets of sweets containing {per} sweets each.',f'After giving {share} sweets to friends, {name} receives {exchange} more. Calculate the final number of sweets.'],packet*per-share+exchange,
            'Calculate the original sweets, then account for the two changes.',
            [('Find the initial quantity.',rf'{packet}\times{per}={packet*per}'),('Subtract the sweets shared.',rf'{packet*per}-{share}={packet*per-share}'),('Add the sweets received.',rf'{packet*per-share}+{exchange}={packet*per-share+exchange}')],
            'Apply the changes in the order they happen.')
    if mode=='classroom_groups':
        name=choice(['Ms Dlamini','Mr Nkosi','Ms Mokoena','Ms Naidoo']); girls=randint(13,23); boys=randint(12,22); moved=randint(2,min(8,boys-2)); joined=randint(1,6)
        return story([f'{name} has {girls} girls and {boys} boys in a class.',f'{moved} learners leave for a sports event and {joined} learners join the class. How many learners are now in the room?'],girls+boys-moved+joined,
            'Add the two groups, then subtract those leaving and add those arriving.',
            [('Calculate the original class size.',rf'{girls}+{boys}={girls+boys}'),('Subtract those leaving.',rf'{girls+boys}-{moved}={girls+boys-moved}'),('Add those arriving.',rf'{girls+boys-moved}+{joined}={girls+boys-moved+joined}')],
            'Count changes to the class size rather than changing the original numbers of boys and girls separately.')
    if mode=='class_fund_difference':
        name=choice(['Linda','Amina','Thabo','Lerato','Karabo']); cash=randint(70,150); bought=randint(3,7); each=randint(12,22); raised=randint(20,75)
        return story([f'{name} manages R{cash} in a class fund.',f'The class buys {bought} notebooks at R{each} each and raises another R{raised}. Find the final signed balance of the class fund.'],cash-bought*each+raised,
            'Subtract the notebook expense, then add the money raised.',
            [('Calculate the notebook cost.',rf'{bought}\times{each}={bought*each}'),('Deduct the cost.',rf'{cash}-{bought*each}={cash-bought*each}'),('Add fundraising money.',rf'{cash-bought*each}+{raised}={cash-bought*each+raised}')],
            'A balance can be negative if expenses exceed the available money.')
    if mode=='gift_cost_sharing':
        name=choice(['Lerato','Linda','Amina','Neo']); friends=randint(3,6); paid=randint(25,65); price=randint(140,370); contribution=friends*paid
        return story([f'{name} and friends collect money for a class gift. {friends} friends each contribute R{paid}.',f'The gift costs R{price}. Calculate the signed amount left over or still needed.'],contribution-price,
            'Find the total amount collected, then compare it with the gift price.',
            [('Calculate the contributions.',rf'{friends}\times{paid}={contribution}'),('Subtract the gift price.',rf'{contribution}-{price}={contribution-price}')],
            'A negative answer indicates a shortfall.')
    if mode=='test_marks_reverse':
        name=choice(['Linda','Thabo','Amina','Karabo','Nandi']); original=randint(35,68); extra=randint(5,14); deducted=randint(3,11); revised=original+extra-deducted
        return story([f'{name} receives a revised test mark of {revised}.',f'The teacher added {extra} marks for correct working and deducted {deducted} marks for an error. Determine the original mark.'],original,
            'Reverse the two adjustments to recover the original mark.',
            [('Undo the deduction.',rf'{revised}+{deducted}={revised+deducted}'),('Undo the added marks.',rf'{revised+deducted}-{extra}={original}')],
            'Reverse the adjustments in the opposite order.')
    raise ValueError(f'Unknown Grade 9 integer word-problem family: {mode}')

def _build(skill, mode, level):
    if mode.startswith("exam_"):
        return _exam_build(mode)
    advanced=level=='advanced'
    a=randint(3,25); b=randint(3,17); c=randint(2,9)
    neg=-a; negb=-b
    def result(q, ans, why, lines, rule='None.', instruction='Calculate:', hint='Use the correct integer sign rule.'):
        return _math(q,ans,why,lines,rule,instruction,hint)
    if skill=='Properties of Integers':
        if mode=='additive_inverse':
            q=rf'{a}+x=0'; v=-a
            return result(q,v,'An integer and its additive inverse have sum zero.', ['An opposite pair adds to zero.',mathjax(rf'{a}+({v})=0')],r'a+(-a)=0','Find the missing integer:')
        if mode=='zero_identity':
            q=rf'{neg}+0'; return result(q,neg,'Adding zero leaves the integer unchanged.',['Apply the additive identity.',mathjax(rf'{neg}+0={neg}')],r'a+0=a')
        if mode=='multiplicative_identity':
            q=rf'{neg}\times1';return result(q,neg,'Multiplying by one leaves the integer unchanged.',['Apply the multiplicative identity.',mathjax(rf'{neg}\times1={neg}')],r'a\times1=a')
        if mode=='commutative_add':
            q=rf'{neg}+{b}={b}+x';return result(q,neg,'Changing the order of the two addends does not change their sum.',['Match the addends on both sides.',mathjax(rf'{neg}+{b}={b}+({neg})')],r'a+b=b+a','Find the missing integer:')
        if mode=='associative_add':
            q=rf'({neg}+{b})+{c}={neg}+(x+{c})';return result(q,b,'Regrouping three addends does not change their sum.',['The middle addend remains the same.',mathjax(rf'({neg}+{b})+{c}={neg}+({b}+{c})')],r'(a+b)+c=a+(b+c)','Find the missing integer:')
        if mode=='distributive':
            q=rf'{c}({a}+{b})'; v=c*(a+b)
            return result(q,v,'Multiply the outside number by each term inside the brackets.',['Expand the brackets.',mathjax(rf'{c}({a}+{b})={c}\times{a}+{c}\times{b}'),'Multiply, then add.',mathjax(rf'={c*a}+{c*b}={v}')],r'a(b+c)=ab+ac')
        if mode=='subtract_negative':
            q=rf'{a}-({negb})';v=a+b
            return result(q,v,'Subtracting a negative is equivalent to adding a positive.',['Change subtraction of a negative into addition.',mathjax(rf'{a}-({negb})={a}+{b}={v}')],r'a-(-b)=a+b')
        if mode=='missing_property':
            q=rf'{neg}+{b}={b}+x';return result(q,neg,'Use the commutative property of addition to rearrange the numbers.',['Write the second addend first.',mathjax(rf'{neg}+{b}={b}+({neg})')],r'a+b=b+a','Find x:')
        if mode=='distributive_missing':
            q=rf'{c}({a}+x)={c*a}+{c*b}';return result(q,b,'The distributive property multiplies each bracket term by the same outside number.',['Compare the two expanded terms.',mathjax(rf'{c}({a}+{b})={c*a}+{c*b}')],r'a(b+c)=ab+ac','Find x:')
        if mode=='inverse_nested':
            q=rf'{a}+(x+({neg}))={b}';return result(q,b,'The opposite terms cancel, leaving the missing integer.',['Combine the opposite terms.',mathjax(rf'{a}+({b}+({neg}))={b}')],r'a+(-a)=0','Find x:')
        if mode=='property_counterexample':
            q=rf'{a}-({negb})';v=a+b
            return result(q,v,'Subtraction is not commutative; changing the order of terms changes the expression.',['Subtracting a negative means adding.',mathjax(rf'{a}-({negb})={a}+{b}={v}')],r'a-(-b)=a+b','Calculate and check the sign:')
        if mode=='factor_distribute':
            q=rf'{c}\times({neg}+{b})';v=c*(-a+b)
            return result(q,v,'Distribute the positive factor over one negative and one positive term.',['Multiply each term.',mathjax(rf'{c}({neg}+{b})=({-c*a})+{c*b}'),'Add the signed terms.',mathjax(rf'={v}')],r'a(b+c)=ab+ac')
        if mode=='inverse_equation':
            q=rf'{neg}+x={b}-{a}';return result(q,b,'Adding the inverse of a negative integer cancels it.',['Add the opposite integer to both sides.',mathjax(rf'x={b}-{a}+{a}={b}')],r'a+(-a)=0','Solve for x:')
        if mode=='zero_product':
            q=rf'({neg}+{a})\times({b}+{c})';return result(q,0,'A product containing zero is zero.',['Simplify the first bracket.',mathjax(rf'({neg}+{a})\times({b}+{c})=0\times({b+c})=0')],r'0\times a=0')
    if skill=='Addition and Subtraction':
        if mode=='add_opposites': q=rf'{neg}+{b}';v=-a+b
        elif mode=='subtract_negative':q=rf'{negb}-({neg})';v=-b+a
        elif mode=='mixed_three':q=rf'{a}+({negb})-({neg})';v=a-b+a
        elif mode=='inverse_distance':q=rf'{a}-({neg})';v=2*a
        elif mode=='negative_sum':q=rf'{neg}+({negb})';v=-a-b
        elif mode=='difference_of_negatives':q=rf'{neg}-({negb})';v=-a+b
        elif mode=='nested_subtraction':q=rf'{neg}-({b}-({neg}))';v=-a-(b+a)
        elif mode=='missing_addend':q=rf'{neg}+x={b}';v=a+b
        elif mode=='missing_subtrahend':q=rf'{a}-x={neg}';v=2*a
        elif mode=='difference_compare':q=rf'{neg}-({negb})';v=-a+b
        elif mode=='balanced_sum':q=rf'{neg}+{b}+{a}+({negb})+{c}';v=c
        elif mode=='bracketed_sum':q=rf'({neg}+{b})-({negb}+{c})';v=-a+2*b-c
        else:q=rf'-({neg}+{b})+{c}';v=a-b+c
        missing='x' in q
        if missing:
            return result(q,v,'Use an inverse operation to isolate x.',['Undo the addition or subtraction.',mathjax(rf'x={v}'),'Verify by substitution.',mathjax(q.replace('x',f'({v})'))],r'\text{Use inverse operations.}','Solve for x:')
        return result(q,v,'Work from the innermost brackets and apply integer sign rules.',['Simplify the signed additions and subtractions.',mathjax(rf'{q}={v}')],r'a-(-b)=a+b')
    if skill=='Multiplication and Division':
        if mode=='negative_product': q=rf'{neg}\times{b}';v=-a*b
        elif mode=='two_negatives':q=rf'{neg}\times({negb})';v=a*b
        elif mode=='negative_quotient':q=rf'{-a*b}\div{b}';v=-a
        elif mode=='repeated_addition':q='+'.join([f'({neg})']*c);v=-a*c
        elif mode=='sign_count':q=rf'({neg})\times({negb})\times(-{c})';v=-a*b*c
        elif mode=='missing_factor':q=rf'{neg}\times x={-a*b}';v=b
        elif mode=='product_quotient':q=rf'({neg}\times{b})\div({-c})';v=a*b//c if (a*b)%c==0 else None
        elif mode=='missing_divisor':q=rf'{-a*b}\div x={neg}';v=b
        elif mode=='sign_chain':q=rf'({neg})\times({negb})\times({-c})\div{b}';v=-a*c
        elif mode=='equal_products':q=rf'{neg}\times{b}=x\times{a}';v=-b
        elif mode=='multi_factor':q=rf'{neg}\times({negb})\times{c}';v=a*b*c
        else:q=rf'x\times({negb})={a*b}';v=-a
        if v is None:
            q=rf'({-c*b}\times{a})\div({-c})';v=a*b
        if 'x' in q.replace(r'\times', ''):
            return result(q,v,'Undo multiplication or division to isolate the missing integer.',['Divide or multiply both sides by the relevant integer.',mathjax(rf'x={v}'),'Check by substitution.',mathjax(q.replace('x',f'({v})'))],r'a\div b=c\iff a=bc','Find the missing integer:')
        return result(q,v,'Two negative factors give a positive product; one negative factor gives a negative product.',['Apply the multiplication/division sign rules.',mathjax(rf'{q}={v}')],r'(-a)(-b)=ab')
    if skill=='Combined Operations':
        if mode=='multiply_then_add':q=rf'{a}+({negb})\times{c}';v=a-b*c
        elif mode=='bracket_then_multiply':q=rf'{c}\times({a}+({negb}))';v=c*(a-b)
        elif mode=='divide_then_subtract':q=rf'{a*b}\div({negb})-{c}';v=-a-c
        elif mode=='distribute_negatives':q=rf'({neg})({b}+({-c}))';v=-a*(b-c)
        elif mode=='zero_bracket':q=rf'{a}-({b}+{c})\times0';v=a
        elif mode=='negative_brackets':q=rf'({neg})\times({b}-{a})';v=-a*(b-a)
        elif mode=='double_bracket':q=rf'{c}({a}-{b})+{b}({neg}+{c})';v=c*(a-b)+b*(-a+c)
        elif mode=='mixed_quotients':q=rf'{-a*b}\div{b}+{c*a}\div({-c})';v=-2*a
        elif mode=='product_sum':q=rf'{neg}\times({b}+{c})-({negb})\times{c}';v=-a*(b+c)+b*c
        elif mode=='multiple_operations':q=rf'{a}-{b}\times({-c})+({neg})';v=b*c
        elif mode=='nested_bodmas':q=rf'{c}({b}-({a}+({negb})))';v=c*(2*b-a)
        else:q=rf'{neg}({b}+{c})-({neg}\times{b}+{neg}\times{c})';v=0
        detail = ['Identify which brackets, products and quotients must be calculated first.']
        if mode=='multiply_then_add': detail += [mathjax(rf'{a}+({-b*c})'), 'Add the signed terms.']
        elif mode=='bracket_then_multiply': detail += [mathjax(rf'{c}\times({a-b})'), 'Multiply the bracket result.']
        elif mode=='divide_then_subtract': detail += [mathjax(rf'{-a}-{c}'), 'Subtract the remaining number.']
        elif mode=='distribute_negatives': detail += [mathjax(rf'({neg})\times({b-c})'), 'Multiply the simplified bracket.']
        elif mode=='zero_bracket': detail += [mathjax(rf'{a}-0'), 'Any number multiplied by zero is zero.']
        elif mode=='negative_brackets': detail += [mathjax(rf'({neg})\times({b-a})'), 'Apply the multiplication sign rule.']
        elif mode=='double_bracket': detail += [mathjax(rf'{c*(a-b)}+({b*(-a+c)})'), 'Add the two results.']
        elif mode=='mixed_quotients': detail += [mathjax(rf'({-a})+({-a})'), 'Add the two quotients.']
        elif mode=='product_sum': detail += [mathjax(rf'({-a*(b+c)})-({-b*c})'), 'Subtract the signed product.']
        elif mode=='multiple_operations': detail += [mathjax(rf'{a}+{b*c}+({neg})'), 'Add like signed terms.']
        elif mode=='nested_bodmas': detail += [mathjax(rf'{c}({b}-({a-b}))'), 'Simplify the remaining bracket.']
        else: detail += ['Expand the brackets in both expressions and compare the results.']
        detail += [mathjax(rf'= {v}')]
        return result(q,v,'Apply BODMAS: brackets first, then multiplication or division, then addition or subtraction.',detail,r'\text{BODMAS}')
    if skill=='Powers and Roots':
        square=choice([4,9,16,25,36,49,64,81,100]);root=isqrt(square)
        if mode=='negative_square':q=rf'-({c}^2)';v=-(c*c)
        elif mode=='square_negative':q=rf'(-{c})^2';v=c*c
        elif mode=='cube_negative':q=rf'(-{c})^3';v=-(c**3)
        elif mode=='square_root_difference':q=rf'\sqrt{{{square}}}-\sqrt{{{(root-1)**2}}}';v=1
        elif mode=='cube_root':q=rf'\sqrt[3]{{{-c**3}}}';v=-c
        elif mode=='sum_of_powers':q=rf'{c}^2-({b})^2';v=c*c-b*b
        elif mode=='opposite_squares':q=rf'(-{c})^2-({c}^2)';v=0
        elif mode=='powers_roots_mix':q=rf'\sqrt{{{square}}}\times(-{c})+({b})^2';v=-root*c+b*b
        elif mode=='negative_of_power':q=rf'-(-{c})^2+(-{b})^3';v=-c*c-b**3
        elif mode=='cube_root_expression':q=rf'\sqrt[3]{{{-c**3}}}+\sqrt{{{square}}}';v=-c+root
        elif mode=='zero_exponent_context':q=rf'(-{c})^2-(-{c})^2';v=0
        else:q=rf'(-({c}^2))\times(-1)';v=c*c
        detail=['Calculate each power or root separately. Remember that brackets change which number is squared.']
        if mode=='negative_square':detail += [mathjax(rf'-({c*c})')]
        elif mode=='square_negative':detail += [mathjax(rf'(-{c})\times(-{c})')]
        elif mode=='cube_negative':detail += [mathjax(rf'(-{c})\times(-{c})\times(-{c})')]
        elif mode=='square_root_difference':detail += [mathjax(rf'{root}-({root-1})')]
        elif mode=='cube_root':detail += [mathjax(rf'\sqrt[3]{{{-c**3}}}=-{c}')]
        elif mode=='sum_of_powers':detail += [mathjax(rf'{c*c}-{b*b}')]
        elif mode=='opposite_squares':detail += [mathjax(rf'{c*c}-{c*c}')]
        elif mode=='powers_roots_mix':detail += [mathjax(rf'{root}\times(-{c})+{b*b}')]
        elif mode=='negative_of_power':detail += [mathjax(rf'-{c*c}+({-b**3})')]
        elif mode=='cube_root_expression':detail += [mathjax(rf'({-c})+{root}')]
        elif mode=='zero_exponent_context':detail += [mathjax(rf'{c*c}-{c*c}')]
        else:detail += [mathjax(rf'(-{c*c})\times(-1)')]
        detail += ['Combine the evaluated terms.',mathjax(rf'= {v}')]
        return result(q,v,'A minus sign outside a power differs from a negative base inside brackets. Use principal square roots.',detail,r'(-a)^2=a^2\quad\text{but}\quad -a^2=-(a^2)')
    if skill=='Missing Values and Equations':
        x=randint(-12,12)
        if mode=='addition_equation':q=rf'x+({neg})={x-a}'
        elif mode=='subtraction_equation':q=rf'{a}-x={a-x}'
        elif mode=='multiplication_equation':q=rf'{neg}\times x={-a*x}'
        elif mode=='divide_equation':q=rf'{c}\times x={c*x}'
        elif mode=='inverse_equation':q=rf'x-({negb})={x+b}'
        elif mode=='two_step_equation':q=rf'{c}x-{b}={c*x-b}'
        elif mode=='bracket_equation':q=rf'{c}(x+({negb}))={c*(x-b)}'
        elif mode=='both_sides':q=rf'{c}x+{a}=({c+1})x+({a-x})'
        elif mode=='negative_coefficient':q=rf'{-c}x+{a}={-c*x+a}'
        elif mode=='difference_equation':q=rf'{a}-({c}x+{b})={a-(c*x+b)}'
        else:q=rf'{c}(x+{b})-{a}={c*(x+b)-a}'
        return result(q,x,'Undo the operations in reverse order and isolate x.',['Use inverse operations and simplify the equation.',mathjax(rf'x={x}'),'Substitute the answer into the original equation to verify it.',mathjax(q.replace('x',f'({x})'))],r'\text{Use inverse operations.}','Solve for x:')
    if skill=='Solving Problems with Integers':
        return _word_problem(mode, level)
    raise ValueError(f'No question family for {skill}/{mode}')



def _integer_distractors(answer, count):
                                                                                        
    from random import sample
    offsets = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6,
               8, -8, 10, -10, 12, -12]
    candidates = [answer + n for n in offsets]
    if -answer != answer:
        candidates.append(-answer)
    if answer != 0:
        candidates.extend((answer * 2, answer // 2))
    candidates = list(dict.fromkeys(x for x in candidates if x != answer))
    return sample(candidates, count)


def _integer_true_false(skill, mode, question, value, formula, reason, steps, hint):
                                                                              
    is_correct = choice((True, False))
    claimed = value if is_correct else choice(_integer_distractors(value, 5))
    if skill == 'Missing Values and Equations':
        statement = rf'\quad\text{{A learner states that }}x={claimed}\text{{ satisfies the equation.}}'
    else:
        statement = rf'\quad\text{{A learner obtains }}{claimed}\text{{ as the answer.}}'
    question = rf'\begin{{gathered}}{question}\\[12pt]{statement.strip()}\end{{gathered}}'
    instruction = 'State if the following statement is True or False:'
    answer = r'\text{True}' if is_correct else r'\text{False}'
    calculations = list(steps) + [
        'Compare the calculated value with the learner\'s answer.',
        mathjax(rf'{value} {"=" if is_correct else r"\ne"} {claimed}'),
        'The statement is ' + ('true.' if is_correct else 'false.'),
    ]
    private = {
        'answer': answer, 'answer_mathjax': mathjax(answer),
        'solution': sections(question, formula, reason, calculations, answer),
        'display_type': 'true_false',
        'mcq_options': [
            {'value': 'A', 'mathjax': mathjax(r'\text{True}'), 'label': 'True'},
            {'value': 'B', 'mathjax': mathjax(r'\text{False}'), 'label': 'False'},
        ],
        'correct_choice': 'A' if is_correct else 'B',
    }
    return question, instruction, 'mcq', value, private, hint


def _integer_dropdown(skill, mode, question, instruction, value, formula, reason, steps, hint):
                                                                              
    candidates = [value] + _integer_distractors(value, 5)
    shuffle(candidates)
    private = {
        'answer': str(value), 'answer_mathjax': mathjax(str(value)),
        'solution': sections(question, formula, reason, steps, str(value)),
        'display_type': 'dropdown',
        'mcq_options': [
            {'value': letter, 'mathjax': mathjax(str(v)), 'label': str(v)}
            for letter, v in zip('ABCDEF', candidates)
        ],
        'correct_choice': 'ABCDEF'[candidates.index(value)],
    }
    if skill == 'Missing Values and Equations':
        prompt = 'Determine the value of x that makes the equation true. Select your answer:'
    elif skill == 'Solving Problems with Integers':
        prompt = 'Solve the following word problem and select the correct answer:'
    else:
        prompt = 'Without using a calculator, calculate and select the correct answer:'
    return question, prompt, 'mcq', value, private, hint

def generate(level, skill, question_type=None, topic='Integers'):
    if topic not in TOPICS or skill not in TOPICS[topic]:
        raise ValueError('Unsupported Grade 9 Term 1 topic or subtopic.')
    if level not in ('foundation','advanced') or question_type not in (None,'text','mcq','true_false','dropdown'):
        raise ValueError('Unsupported practice level or question type.')
    skill = _select_subtopic(topic, skill, level)
    if topic == 'Functions and Relationships':
        return _function_generate(level, skill, question_type)
    if topic == 'Algebraic Expressions':
        return _algebra_generate(level, skill, question_type=question_type, topic=topic)
    if topic == 'Exponents':
        return _generate_exponents(level, skill, question_type)
    mode=_mode(skill, level)
    question,instruction,value,formula,reason,steps,hint=_build(skill,mode,level)
    if question_type == 'true_false':
        return _integer_true_false(skill, mode, question, value, formula, reason, steps, hint)
    if question_type == 'dropdown':
        return _integer_dropdown(skill, mode, question, instruction, value, formula, reason, steps, hint)
    answer=str(value)
    private={
        'answer':answer,
        'answer_mathjax':mathjax(answer),
        'solution':sections(question,formula,reason,steps,answer),
    }
    kind='integer'
    if question_type=='mcq':
                                                                                    
        distractors=[]
        for offset in (1,-1,2,-2,3,-3,4,-4,5,-5,7,-7,10,-10,12,-12):
            candidate=value+offset
            if candidate!=value and candidate not in distractors:distractors.append(candidate)
        if -value!=value and -value not in distractors:distractors.append(-value)
        candidates=[value]+sample(distractors,5)
        shuffle(candidates)
        private['mcq_options']=[{'value':'ABCDEF'[i],'mathjax':mathjax(str(n))} for i,n in enumerate(candidates)]
        private['correct_choice']='ABCDEF'[candidates.index(value)]
        kind='mcq'
    return question,instruction,kind,value,private,hint


                                                                               
EXPONENT_TOPICS = [
    'Writing Numbers in Exponential Form',
    'Comparing and Ordering Powers',
    'Laws of Exponents',
    'Zero and Negative Exponents',
    'Calculations with Exponents',
    'Scientific Notation',
    'Solving Exponential Equations',
    'Solving Problems with Exponents',
]
EXPONENT_FAMILIES = {
    'Writing Numbers in Exponential Form': {
        'foundation': ['find_exponent','repeated_product','factor_group','base_identification','power_of_ten'],
        'advanced': ['hidden_power','power_of_power','square_cube','fraction_power','negative_base']},
    'Comparing and Ordering Powers': {
        'foundation': ['greater_value','difference_of_powers','missing_inequality','signed_square','power_compare_ten'],
        'advanced': ['equal_rewrite','compare_cross_bases','negative_compare','power_gap','ordering_median']},
    'Laws of Exponents': {
        'foundation': ['product_law','quotient_law','power_of_power','product_of_powers','missing_product_exponent'],
        'advanced': ['mixed_exponents','missing_quotient_exponent','nested_power','distributive_product','cancel_expression']},
    'Zero and Negative Exponents': {
        'foundation': ['zero_power','negative_one','negative_two','reciprocal_base','zero_in_expression'],
        'advanced': ['negative_law_combo','negative_fraction','negative_power_of_power','inverse_ratio','missing_negative_exponent']},
    'Calculations with Exponents': {
        'foundation': ['square_plus_cube','power_multiply','power_divide','zero_then_add','signed_bracket'],
        'advanced': ['combined_bodmas','root_and_exponent','fraction_power_mix','negative_exponent_mix','nested_laws']},
    'Scientific Notation': {
        'foundation': ['integer_exponent','decimal_exponent','expand_power','digit_shift','count_zeros'],
        'advanced': ['scientific_multiply','scientific_divide','scientific_compare','scientific_convert','standardise_coefficient']},
    'Solving Problems with Exponents': {
        'foundation': ['doubling_cells','square_tiles','cube_boxes','tenfold_savings','powers_of_two_seats'],
        'advanced': ['growth_reverse','network_nodes','warehouse_cartons','bacteria_two_stage','scientific_distance']},
}
                                                                                      
EXPONENT_FAMILIES['Laws of Exponents']['foundation'] += [
    'power_of_product_three', 'zero_sum_law', 'combined_product_quotient']
EXPONENT_FAMILIES['Laws of Exponents']['advanced'] += [
    'negative_base_power', 'missing_three_laws', 'fraction_ratio_powers']
EXPONENT_FAMILIES['Zero and Negative Exponents']['foundation'] += [
    'fraction_repeated', 'sum_negative_powers', 'bracket_negative_power']
EXPONENT_FAMILIES['Zero and Negative Exponents']['advanced'] += [
    'negative_fraction_product', 'negative_sum_two_bases', 'reciprocal_double_inverse',
    'correct_statement_count']
EXPONENT_FAMILIES['Scientific Notation']['foundation'] += [
    'decimal_shift_exponent', 'coefficient_normalisation']
EXPONENT_FAMILIES['Scientific Notation']['advanced'] += [
    'valid_scientific_count', 'small_decimal_scientific', 'scientific_negative_combine']
EXPONENT_FAMILIES['Calculations with Exponents']['foundation'] += [
    'negative_reciprocal_sum', 'zero_plus_positive']
EXPONENT_FAMILIES['Calculations with Exponents']['advanced'] += [
    'signed_exponent_chain', 'negative_exponent_fraction_sum']
EXPONENT_FAMILIES['Solving Exponential Equations'] = {
    'foundation': [
        'same_base_direct', 'power_of_ten_equation', 'square_base_rewrite',
        'negative_exponent_equation', 'table_lookup_exponent',
        'missing_exponent_offset', 'reciprocal_equation'],
    'advanced': [
        'shifted_negative_exponent', 'two_sided_exponents',
        'convert_power_base', 'double_exponent_offset',
        'difference_of_exponents', 'nested_power_equation',
        'exponent_from_product', 'negative_power_equation'],
}
_exp_lock = Lock()
_exp_decks = {}


def _exp_mode(skill, level):
    key = (skill, level)
    with _exp_lock:
        if not _exp_decks.get(key):
            deck = list(EXPONENT_FAMILIES[skill][level]); shuffle(deck)
            _exp_decks[key] = deck
        return _exp_decks[key].pop()


def _exp_tex(value):
    if isinstance(value, Fraction) and value.denominator != 1:
        return rf'\dfrac{{{value.numerator}}}{{{value.denominator}}}'
    return str(int(value))


def _exp_question(skill, mode, level):
    advanced = level == 'advanced'
    b = randint(2, 5)
    n = randint(2, 4)
    m = randint(2, 4)
    k = randint(2, 4)
    instruction = 'Without using a calculator, calculate:'
    rule = 'None.'
    hint = 'Identify the base and the exponent, then apply the relevant exponent rule.'

    def out(q, value, reason, steps, formula=None, prompt=None, clue=None):
        value = Fraction(value)
        return (q, prompt or instruction, value, formula or rule, reason, steps, clue or hint)

    def steps1(label, *pairs):
        parts = [label]
        for item in pairs: parts.append(mathjax(item))
        return parts

                                                                              
    if skill == 'Solving Exponential Equations':
        instruction = 'Find the value of x:'
        if mode in ('same_base_direct', 'table_lookup_exponent'):
            q = rf'{b}^x={b**n}'
            v = n
            return out(q,v,'Rewrite the right-hand side as a power of the same base.',steps1('Identify the repeated factor.',rf'{b**n}={b}^{n}',rf'{b}^x={b}^{n}',rf'x={n}'),r'a^m=a^n\Rightarrow m=n\quad(a>0,\ a\ne1)',instruction)
        if mode == 'power_of_ten_equation':
            q=rf'10^x={10**n}'
            return out(q,n,'Count the zeros to determine the exponent of ten.',steps1('Express the number as a power of ten.',rf'{10**n}=10^{n}',rf'x={n}'),r'10^n=1\text{ followed by }n\text{ zeros}',instruction)
        if mode == 'square_base_rewrite':
            q=rf'{b*b}^x={b}^{2*n}'
            return out(q,n,'Write the square base as a power of the smaller base.',steps1('Use the same base on both sides.',rf'({b}^2)^x={b}^{2*n}',rf'{b}^{{2x}}={b}^{2*n}',rf'2x={2*n}\Rightarrow x={n}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'negative_exponent_equation':
            q=rf'{b}^x=\dfrac{{1}}{{{b**n}}}'
            return out(q,-n,'A reciprocal of a power has a negative exponent.',steps1('Convert the fraction.',rf'\dfrac{{1}}{{{b**n}}}={b}^{{-{n}}}',rf'x=-{n}'),r'a^{-n}=\dfrac{1}{a^n}',instruction)
        if mode == 'missing_exponent_offset':
            delta=randint(1,4); q=rf'{b}^{{x+{delta}}}={b}^{n+delta}'
            return out(q,n,'Equal positive bases imply equal exponents.',steps1('Compare the exponents.',rf'x+{delta}={n+delta}',rf'x={n+delta}-{delta}={n}'),r'a^u=a^v\Rightarrow u=v',instruction)
        if mode == 'reciprocal_equation':
            q=rf'\left(\dfrac{{1}}{{{b}}}\right)^x=\dfrac{{1}}{{{b**n}}}'
            return out(q,n,'Both sides are powers of the same fraction.',steps1('Rewrite the right-hand fraction.',rf'\dfrac{{1}}{{{b**n}}}=\left(\dfrac{{1}}{{{b}}}\right)^{n}',rf'x={n}'),r'(1/a)^n=1/a^n',instruction)
        if mode == 'shifted_negative_exponent':
            offset=randint(1,4); q=rf'{b}^{{x+{offset}}}=\dfrac{{1}}{{{b**n}}}'
            v=-n-offset
            return out(q,v,'Write the reciprocal as a negative power, then solve the exponent equation.',steps1('Rewrite with a common base.',rf'{b}^{{x+{offset}}}={b}^{{-{n}}}',rf'x+{offset}=-{n}',rf'x=-{n}-{offset}={v}'),r'a^{-n}=\dfrac1{a^n}',instruction)
        if mode == 'two_sided_exponents':
            delta=randint(1,4); constant=randint(1,4)
            q=rf'{b}^{{2x+{delta}}}={b}^{{x+{delta+n}}}'
            return out(q,n,'Match the exponents, then solve the resulting linear equation.',steps1('Equate exponents.',rf'2x+{delta}=x+{delta+n}',rf'2x-x={delta+n}-{delta}',rf'x={n}'),r'a^u=a^v\Rightarrow u=v',instruction)
        if mode == 'convert_power_base':
            q=rf'{b}^{{x+{m}}}=({b}^{n})^2'
            v=2*n-m
            return out(q,v,'Use the power-of-a-power law first.',steps1('Rewrite the right side.',rf'({b}^{n})^2={b}^{2*n}',rf'x+{m}={2*n}',rf'x={2*n}-{m}={v}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'double_exponent_offset':
            offset=randint(1,3); q=rf'({b}^2)^{{x+{offset}}}={b}^{2*(n+offset)}'
            return out(q,n,'Expand the exponent on the left and compare the powers.',steps1('Apply the power-of-a-power law.',rf'{b}^{{2(x+{offset})}}={b}^{2*(n+offset)}',rf'2(x+{offset})={2*(n+offset)}',rf'x={n}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'difference_of_exponents':
            q=rf'\dfrac{{{b}^x}}{{{b}^{m}}}={b}^{n}'
            v=n+m
            return out(q,v,'Subtract exponents when dividing equal bases.',steps1('Apply the quotient law.',rf'{b}^{{x-{m}}}={b}^{n}',rf'x-{m}={n}',rf'x={n+m}'),r'a^m\div a^n=a^{m-n}',instruction)
        if mode == 'nested_power_equation':
            q=rf'({b}^{{x-{m}}})^2={b}^{2*n}'
            v=n+m
            return out(q,v,'Multiply exponents outside and inside brackets.',steps1('Expand the outer power.',rf'{b}^{{2(x-{m})}}={b}^{2*n}',rf'2(x-{m})={2*n}',rf'x={n+m}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'exponent_from_product':
            q=rf'{b}^x\times{b}^{m}={b}^{n+m}'
            return out(q,n,'Add exponents in a product with a common base.',steps1('Apply the product law.',rf'{b}^{{x+{m}}}={b}^{n+m}',rf'x+{m}={n+m}',rf'x={n}'),r'a^ma^n=a^{m+n}',instruction)
        q=rf'{b}^{{x-{m}}}=\dfrac{{1}}{{{b**n}}}'
        v=m-n
        return out(q,v,'Rewrite the reciprocal, compare exponents, and solve.',steps1('Express with the same base.',rf'{b}^{{x-{m}}}={b}^{{-{n}}}',rf'x-{m}=-{n}',rf'x={m}-{n}={v}'),r'a^{-n}=\dfrac1{a^n}',instruction)

    if skill == 'Laws of Exponents' and mode in (
        'power_of_product_three','zero_sum_law','combined_product_quotient',
        'negative_base_power','missing_three_laws','fraction_ratio_powers'):
        if mode=='power_of_product_three':
            q=rf'({b}^2\times{m})^2'; v=(b*b*m)**2
            return out(q,v,'Square each factor; a power of a power multiplies exponents.',steps1('Apply the law to both factors.',rf'({b}^2)^2\times{m}^2={b}^4\times{m}^2',rf'={b**4}\times{m*m}={v}'),r'(ab)^n=a^nb^n')
        if mode=='zero_sum_law':
            q=rf'{b}^0+{b}^{n}'; v=1+b**n
            return out(q,v,'A nonzero number to power zero equals one, then add.',steps1('Evaluate the separate powers.',rf'{b}^0+{b}^{n}=1+{b**n}={v}'),r'a^0=1\quad(a\ne0)')
        if mode=='combined_product_quotient':
            q=rf'{b}^{n}\times{b}^{m}\div{b}^{n}';v=b**m
            return out(q,v,'Add and subtract exponents of the common base.',steps1('Combine exponents.',rf'{b}^{{{n}+{m}-{n}}}={b}^{m}={v}'),r'a^pa^q\div a^r=a^{p+q-r}')
        if mode=='negative_base_power':
            q=rf'(-{b})^{2*n}\div(-{b})^2';v=b**(2*n-2)
            return out(q,v,'Subtract the exponents; the remaining exponent is even.',steps1('Use the quotient law.',rf'(-{b})^{{{2*n}-2}}=(-{b})^{2*n-2}={v}'),r'a^m\div a^n=a^{m-n}')
        if mode=='missing_three_laws':
            q=rf'\dfrac{{{b}^x\times{b}^{m}}}{{{b}^{n}}}={b}^{m+1}'
            v=n+1
            return out(q,v,'Add powers in the numerator and subtract the denominator exponent.',steps1('Compare exponents.',rf'x+{m}-{n}={m+1}',rf'x={n+1}'),r'a^pa^q/a^r=a^{p+q-r}','Find x:')
        q=rf'\left(\dfrac{{{b}}}{{{m}}}\right)^2\times\left(\dfrac{{{m}}}{{{b}}}\right)^2'
        return out(q,1,'A fraction and its reciprocal multiply to one.',steps1('Combine the fractions.',rf'\left(\dfrac{{{b}\times{m}}}{{{m}\times{b}}}\right)^2=1^2=1'),r'(ab)^n=a^nb^n')

    if skill == 'Zero and Negative Exponents' and mode in (
        'fraction_repeated','sum_negative_powers','bracket_negative_power',
        'negative_fraction_product','negative_sum_two_bases','reciprocal_double_inverse',
        'correct_statement_count'):
        if mode=='fraction_repeated':
            q=rf'\underbrace{{\dfrac1{b}\times\cdots\times\dfrac1{b}}}_{{{n}\text{{ factors}}}}'
            v=Fraction(1,b**n)
            return out(q,v,'A repeated reciprocal product is a negative power.',steps1('Write as a power and convert.',rf'{b}^{{-{n}}}=\dfrac{{1}}{{{b}^{n}}}=\dfrac{{1}}{{{b**n}}}'),r'a^{-n}=\dfrac1{a^n}','Calculate and give a simplified fraction:')
        if mode=='sum_negative_powers':
            q=rf'{b}^{{-1}}+{b}^{{-2}}';v=Fraction(b+1,b*b)
            return out(q,v,'Convert both terms to fractions with a common denominator.',steps1('Use equivalent fractions.',rf'\dfrac1{b}+\dfrac1{b*b}=\dfrac{{{b}}}{{{b*b}}}+\dfrac1{b*b}=\dfrac{{{b+1}}}{{{b*b}}}',rf'={_exp_tex(v)}'),r'a^{-n}=\dfrac1{a^n}')
        if mode=='bracket_negative_power':
            a=b+m; q=rf'({b}+{m})^{{-2}}';v=Fraction(1,a*a)
            return out(q,v,'Calculate the positive bracket first, then take the reciprocal of its square.',steps1('Evaluate inside brackets.',rf'({b}+{m})^{{-2}}={a}^{{-2}}',rf'=\dfrac1{{{a}^2}}=\dfrac1{{{a*a}}}'),r'a^{-n}=\dfrac1{a^n}')
        if mode=='negative_fraction_product':
            q=rf'{b}^{{-2}}\times{m}^{{-1}}';v=Fraction(1,b*b*m)
            return out(q,v,'Convert both negative powers to reciprocals and multiply.',steps1('Multiply fractions.',rf'\dfrac1{b*b}\times\dfrac1{m}=\dfrac1{{{b*b*m}}}'),r'a^{-n}=\dfrac1{a^n}')
        if mode=='negative_sum_two_bases':
            q=rf'{b}^{{-2}}+{m}^{{-2}}';v=Fraction(b*b+m*m,b*b*m*m)
            return out(q,v,'Square both denominators and use a common denominator.',steps1('Convert and add.',rf'\dfrac1{b*b}+\dfrac1{m*m}=\dfrac{{{m*m}+{b*b}}}{{{b*b*m*m}}}',rf'={_exp_tex(v)}'),r'a^{-n}=\dfrac1{a^n}')
        if mode=='reciprocal_double_inverse':
            q=rf'\left(\dfrac1{b}\right)^{{-2}}\times{b}^{{-2}}'
            return out(q,1,'The two factors are reciprocals.',steps1('Rewrite the first term.',rf'{b}^2\times\dfrac1{b*b}={b*b}\times\dfrac1{b*b}=1'),r'(1/a)^{-n}=a^n')
        q=rf'\begin{{array}}{{l}}\text{{How many of the following statements are correct?}}\\{b}^{{-1}}=\dfrac1{b};\\{b}^0=0;\\\left(\dfrac1{b}\right)^{{-1}}={b}\end{{array}}'
        return out(q,2,'The first and third statements are true; any nonzero base to power zero is one.',steps1('Check the three exponent laws.',rf'{b}^{{-1}}=\dfrac1{b}\quad\text{{true}}',rf'{b}^0=1\quad\text{{false as stated}}',rf'\left(\dfrac1{b}\right)^{{-1}}={b}\quad\text{{true}}',r'\text{Correct statements}=2'),r'a^0=1,\ a^{-1}=1/a','Enter the number of correct statements:')

    if skill == 'Calculations with Exponents' and mode in (
        'negative_reciprocal_sum','zero_plus_positive',
        'signed_exponent_chain','negative_exponent_fraction_sum'):
        if mode=='negative_reciprocal_sum':
            q=rf'{b}^2+{b}^{{-1}}';v=Fraction(b*b*b+1,b)
            return out(q,v,'Evaluate the square and write the reciprocal with a common denominator.',steps1('Add the terms.',rf'{b*b}+\dfrac1{b}=\dfrac{{{b*b*b}}}{{{b}}}+\dfrac1{b}={_exp_tex(v)}'),r'a^{-1}=\dfrac1a')
        if mode=='zero_plus_positive':
            q=rf'{b}^0+{m}^3';v=1+m**3
            return out(q,v,'Use the zero-exponent rule before adding.',steps1('Calculate both powers.',rf'1+{m**3}={v}'),r'a^0=1')
        if mode=='signed_exponent_chain':
            q=rf'(-{b})^2-{b}^2+{m}^{{-1}}';v=Fraction(1,m)
            return out(q,v,'The positive squares cancel, leaving a reciprocal.',steps1('Evaluate squares and the negative power.',rf'{b*b}-{b*b}+\dfrac1{m}=\dfrac1{m}'),r'(-a)^2=a^2,\ a^{-1}=1/a')
        q=rf'{b}^{{-1}}+{m}^{{-1}}';v=Fraction(b+m,b*m)
        return out(q,v,'Find a common denominator for the reciprocals.',steps1('Rewrite and add.',rf'\dfrac1{b}+\dfrac1{m}=\dfrac{{{m}}}{{{b*m}}}+\dfrac{{{b}}}{{{b*m}}}={_exp_tex(v)}'),r'a^{-1}=1/a')

    if skill == 'Scientific Notation' and mode in (
        'decimal_shift_exponent','coefficient_normalisation','valid_scientific_count',
        'small_decimal_scientific','scientific_negative_combine'):
        instruction='Determine the missing exponent or coefficient:'
        if mode=='decimal_shift_exponent':
            k=randint(2,9); q=rf'{k}\times10^x=\dfrac{{{k}}}{{{10**n}}}'
            return out(q,-n,'The decimal is less than one, so the exponent is negative.',steps1('Convert the reciprocal to a power of ten.',rf'\dfrac{{{k}}}{{10^{n}}}={k}\times10^{{-{n}}}',rf'x=-{n}'),r'10^{-n}=\dfrac1{10^n}',instruction)
        if mode=='coefficient_normalisation':
            k=randint(12,89);q=rf'{k}\times10^{n}=a\times10^{{{n+1}}}\quad(1\le a<10)'
            v=Fraction(k,10)
            return out(q,v,'Shift the decimal in the coefficient one place left and increase the power by one.',steps1('Rewrite the coefficient.',rf'{k}\times10^{n}=\dfrac{{{k}}}{{10}}\times10^{n+1}',rf'a={_exp_tex(v)}'),r'1\le a<10',instruction)
        if mode=='valid_scientific_count':
            q=rf'\begin{{array}}{{l}}\text{{How many are in correct scientific notation?}}\\{b}\times10^{n};\\{10+b}\times10^{n-1};\\\dfrac{{{b}}}{{10}}\times10^{n+1};\\{m}\times10^{{-{n}}}\end{{array}}'
            return out(q,2,'A proper scientific-notation coefficient is at least one and less than ten.',steps1('Check the coefficient of each term.',rf'1\le {b}<10\quad\text{{valid}}',rf'{10+b}\ge10\quad\text{{invalid}}',rf'0<{b}/10<1\quad\text{{invalid}}',rf'1\le{m}<10\quad\text{{valid}}'),r'1\le a<10','Enter how many statements are in scientific notation:')
        if mode=='small_decimal_scientific':
            v=-n; q=rf'\dfrac{{{b}}}{{{10**n}}}={b}\times10^x'
            return out(q,v,'A small number expressed using powers of ten has a negative exponent.',steps1('Use an inverse power.',rf'\dfrac{{{b}}}{{10^{n}}}={b}\times10^{{-{n}}}',rf'x=-{n}'),r'a\times10^{-n}=a/10^n',instruction)
        k=randint(2,9); q=rf'({k}\times10^{{-{n}}})\times10^{n+m}={k}\times10^x'
        return out(q,m,'Add the exponents when multiplying powers of ten.',steps1('Combine the powers.',rf'10^{{-{n}+{n+m}}}=10^{m}',rf'x={m}'),r'10^a10^b=10^{a+b}',instruction)

    if skill == 'Writing Numbers in Exponential Form':
        instruction = 'Find the missing exponent:'
        if mode == 'find_exponent':
            v = b**n; q = rf'{b}^x={v}'
            return out(q, n, 'Count how often the base is multiplied by itself.', steps1('Write the power as repeated multiplication.', rf'{v}='+r'\times'.join([str(b)]*n),rf'{b}^{n}={v}\quad\Rightarrow\quad x={n}'),r'a^n=\underbrace{a\times\cdots\times a}_{n\text{ factors}}',instruction)
        if mode == 'repeated_product':
            q = r'\times'.join([str(b)]*n)+r'=b^x\quad(b='+str(b)+')'
            return out(q,n,'The exponent counts the equal factors.',steps1('Count the factors.',rf'{b}^{n}='+r'\times'.join([str(b)]*n),rf'x={n}'),r'a^n=a\times a\times\cdots\times a',instruction)
        if mode == 'factor_group':
            value = 10**n; q = rf'10^x={value}'
            return out(q,n,'Each factor of ten contributes one zero to this whole number.',steps1('Express the number as a product of tens.',rf'{value}='+r'\times'.join(['10']*n),rf'x={n}'),r'10^n=10\times\cdots\times10',instruction)
        if mode == 'base_identification':
            q = rf'x^{n}={b**n}\quad(x>0)'
            return out(q,b,'Find the positive whole-number base that gives the stated power.',steps1('Identify a repeated factor.',rf'{b**n}='+r'\times'.join([str(b)]*n),rf'x={b}'),r'a^n=a\times\cdots\times a','Find the positive whole-number base:')
        if mode == 'power_of_ten':
            q = rf'\dfrac{{1}}{{{10**n}}}=10^x'
            return out(q,-n,'A reciprocal of a positive power has a negative exponent.',steps1('Write the reciprocal as a negative power.',rf'\dfrac{{1}}{{10^{n}}}=10^{{-{n}}}',rf'x=-{n}'),r'a^{-n}=\dfrac{1}{a^n}',instruction)
        if mode == 'hidden_power':
            q = rf'({b}^{m})^x={b}^{m*n}'
            return out(q,n,'A power raised to another power multiplies its exponents.',steps1('Use the power-of-a-power law.',rf'({b}^{m})^x={b}^{{{m}x}}',rf'{m}x={m*n}\quad\Rightarrow\quad x={n}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'power_of_power':
            q = rf'({b}^x)^{m}={b}^{m*n}'
            return out(q,n,'Multiply the unknown exponent by the exponent outside the bracket.',steps1('Compare exponents of equal positive bases.',rf'{b}^{{{m}x}}={b}^{m*n}',rf'x={n}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'square_cube':
            q = rf'({b}^{n})^2={b}^x'
            return out(q,2*n,'Multiply the exponents, not the bases.',steps1('Apply the power-of-a-power law.',rf'({b}^{n})^2={b}^{{{n}\times2}}={b}^{2*n}',rf'x={2*n}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'fraction_power':
            q = rf'\dfrac{{1}}{{{b}^{n}}}={b}^x'
            return out(q,-n,'A reciprocal corresponds to a negative exponent.',steps1('Use the reciprocal form.',rf'\dfrac{{1}}{{{b}^{n}}}={b}^{{-{n}}}',rf'x=-{n}'),r'a^{-n}=\dfrac{1}{a^n}',instruction)
        q = rf'(-{b})^x=-{b**3}'
        return out(q,3,'An odd exponent of a negative base gives a negative result.',steps1('Multiply three negative bases.',rf'(-{b})^3=-{b**3}',r'x=3'),r'(-a)^{2n+1}<0',instruction)

    if skill == 'Comparing and Ordering Powers':
        instruction='Without using a calculator, calculate:'
        if mode == 'greater_value':
            a=b**n; c=b**(n+1)
                                                                                                           
            q=rf'{b}^{n}\quad\text{{and}}\quad {b}^{n+1}'
            return out(q,c,'Both powers have the same positive base. Compare their exponents, then calculate the larger power.',steps1('Calculate the value of each power.',rf'{b}^{n}={a}\quad\text{{and}}\quad {b}^{n+1}={c}','Compare the two values and identify the larger one.',rf'{c}>{a}\quad\therefore\quad\boxed{{{c}}}'),r'b^r<b^s\ \text{for }b>1,\ r<s','Without using a calculator, determine the value of the larger expression:')
        if mode == 'difference_of_powers':
            a=b**n;c=b**(n+1);q=rf'{b}^{n+1}-{b}^{n}'
            return out(q,c-a,'Calculate both powers before subtracting.',steps1('Evaluate the two powers.',rf'{c}-{a}={c-a}'),r'\text{Evaluate powers before subtraction.}')
        if mode == 'missing_inequality':
            q=rf'{b}^{n}<{b}^x<{b}^{n+2}\quad(x\in\mathbb{{Z}})'
            return out(q,n+1,'Only the integer exponent between the two given exponents satisfies the strict inequalities.',steps1('Compare increasing powers of the same base.',rf'{b}^{n}<{b}^{n+1}<{b}^{n+2}',rf'x={n+1}'),r'b^r<b^s\ \text{when}\ r<s\ \text{and}\ b>1','Find x:')
        if mode == 'signed_square':
            q=rf'(-{b})^2-(-{b**2})'
            return out(q,2*b*b,'The squared negative base becomes positive; subtracting a negative increases the value.',steps1('Evaluate the power.',rf'{b*b}-(-{b*b})={2*b*b}'),r'(-a)^2=a^2')
        if mode == 'power_compare_ten':
            q=rf'10^{n+1}-10^{n}'
            return out(q,9*(10**n),'Powers of ten differ by a factor of ten.',steps1('Write the powers as whole numbers.',rf'{10**(n+1)}-{10**n}={9*(10**n)}'),r'10^{n+1}=10\times10^n')
        if mode == 'equal_rewrite':
            q=rf'{b}^{m+n}=({b}^{m})^x\quad\text{{with }}x\in\mathbb{{Q}}'
            return out(q,Fraction(m+n,m),'Rewrite the right side using the power-of-a-power law and equate exponents.',steps1('Compare exponents.',rf'{m}x={m+n}',rf'x=\dfrac{{{m+n}}}{{{m}}}'),r'(a^m)^n=a^{mn}','Find x:')
        if mode == 'compare_cross_bases':
            a=(b*b)**n;c=b**(2*n);q=rf'({b*b})^{n}-{b}^{2*n}'
            return out(q,0,'Both expressions represent the same power because the first base is a square.',steps1('Rewrite the base as a square.',rf'({b}^2)^{n}={b}^{2*n}',rf'{c}-{c}=0'),r'(a^m)^n=a^{mn}')
        if mode == 'negative_compare':
            q=rf'(-{b})^{n*2}-(-{b})^{n*2+1}'
            a=b**(n*2);c=-(b**(n*2+1))
            return out(q,a-c,'An even power of a negative base is positive; an odd power is negative.',steps1('Determine each sign before subtracting.',rf'{a}-({c})={a-c}'),r'(-a)^{2n}>0,\quad(-a)^{2n+1}<0')
        if mode == 'power_gap':
            q=rf'{b}^{n+2}\div {b}^{n}'
            return out(q,b*b,'Dividing powers with the same nonzero base subtracts their exponents.',steps1('Subtract the exponents.',rf'{b}^{{{n+2}-{n}}}={b}^2={b*b}'),r'a^m\div a^n=a^{m-n}')
        q=rf'{b}^{n};\quad {b}^{n+1};\quad {b}^{n+2}'
        return out(q,b**(n+1),'Arrange the powers in ascending order. The middle expression is the second value.',steps1('Calculate the three powers.',rf'{b}^{n}={b**n};\quad {b}^{n+1}={b**(n+1)};\quad {b}^{n+2}={b**(n+2)}','Identify the value between the smallest and largest.',rf'{b**n}<{b**(n+1)}<{b**(n+2)}'),r'b^r<b^s\ \text{for }b>1,\ r<s','Without using a calculator, determine the value of the middle term:')

    if skill == 'Laws of Exponents':
        instruction='Simplify, then enter the numerical value:'
        if mode == 'product_law':
            q=rf'{b}^{n}\times{b}^{m}';v=b**(n+m)
            return out(q,v,'Multiply same-base powers by adding exponents.',steps1('Add the exponents.',rf'{b}^{{{n}+{m}}}={b}^{n+m}',rf'={v}'),r'a^m\times a^n=a^{m+n}',instruction)
        if mode == 'quotient_law':
            q=rf'{b}^{n+m}\div{b}^{m}';v=b**n
            return out(q,v,'Divide same-base powers by subtracting exponents.',steps1('Subtract the exponents.',rf'{b}^{{{n+m}-{m}}}={b}^{n}',rf'={v}'),r'a^m\div a^n=a^{m-n}',instruction)
        if mode == 'power_of_power':
            q=rf'({b}^{m})^{n}';v=b**(m*n)
            return out(q,v,'Multiply the two exponents.',steps1('Apply the power-of-a-power law.',rf'({b}^{m})^{n}={b}^{{{m}\times{n}}}',rf'={v}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'product_of_powers':
            q=rf'({b}\times{m})^{n}';v=(b*m)**n
            return out(q,v,'The power of a product applies to both factors.',steps1('Raise each factor to the power.',rf'({b}\times{m})^{n}={b}^{n}\times{m}^{n}',rf'={b**n}\times{m**n}={v}'),r'(ab)^n=a^nb^n',instruction)
        if mode == 'missing_product_exponent':
            q=rf'{b}^{n}\times{b}^{m}={b}^x'
            return out(q,n+m,'Add the exponents for the same base.',steps1('Combine equal-base powers.',rf'{b}^{n}\times{b}^{m}={b}^{n+m}',rf'x={n+m}'),r'a^m a^n=a^{m+n}','Find x:')
        if mode == 'mixed_exponents':
            q=rf'\dfrac{{{b}^{n+m}\times{b}^{k}}}{{{b}^{m}}}';v=b**(n+k)
            return out(q,v,'Add the numerator exponents, then subtract the denominator exponent.',steps1('Combine all exponents.',rf'{b}^{{{n+m}+{k}-{m}}}={b}^{n+k}',rf'={v}'),r'\dfrac{a^pa^q}{a^r}=a^{p+q-r}',instruction)
        if mode == 'missing_quotient_exponent':
            q=rf'\dfrac{{{b}^{n+m}}}{{{b}^{m}}}={b}^x'
            return out(q,n,'Subtract the exponent in the denominator.',steps1('Apply the quotient law.',rf'{b}^{{{n+m}-{m}}}={b}^{n}',rf'x={n}'),r'a^m\div a^n=a^{m-n}','Find x:')
        if mode == 'nested_power':
            b=randint(2,4);n=2;m=2;k=randint(2,3)
            q=rf'(({b}^{n})^{m})^{k}';v=b**(n*m*k)
            return out(q,v,'Multiply the three nested exponents.',steps1('Combine powers from the inside outward.',rf'{b}^{{{n}\times{m}\times{k}}}={b}^{n*m*k}',rf'={v}'),r'((a^m)^n)^p=a^{mnp}',instruction)
        if mode == 'distributive_product':
            q=rf'({b}\times{m})^{n}\div{m}^{n}';v=b**n
            return out(q,v,'Distribute the exponent over the product, then cancel equal powers.',steps1('Apply the product-power law.',rf'\dfrac{{{b}^{n}{m}^{n}}}{{{m}^{n}}}={b}^{n}',rf'={v}'),r'(ab)^n=a^nb^n',instruction)
        q=rf'\dfrac{{{b}^{n+m}\times{b}^{k}}}{{{b}^{m+k}}}';v=b**n
        return out(q,v,'Add numerator exponents and subtract denominator exponents.',steps1('Simplify the exponents.',rf'{b}^{{{n+m}+{k}-{m+k}}}={b}^{n}',rf'={v}'),r'\dfrac{a^pa^q}{a^r}=a^{p+q-r}',instruction)

    if skill == 'Zero and Negative Exponents':
        instruction='Calculate. Enter a simplified fraction or integer:'
        if mode == 'zero_power':
            q=rf'(-{b})^0'
            return out(q,1,'Any nonzero base raised to zero equals one.',steps1('Apply the zero-exponent law.',rf'(-{b})^0=1'),r'a^0=1\ (a\ne0)',instruction)
        if mode == 'negative_one':
            q=rf'{b}^{{-1}}'
            return out(q,Fraction(1,b),'A negative exponent moves the positive power into the denominator.',steps1('Apply the reciprocal law.',rf'{b}^{{-1}}=\dfrac{{1}}{{{b}}}'),r'a^{-n}=\dfrac{1}{a^n}',instruction)
        if mode == 'negative_two':
            q=rf'{b}^{{-2}}'
            return out(q,Fraction(1,b*b),'Square the base in the denominator.',steps1('Use a positive exponent in the denominator.',rf'{b}^{{-2}}=\dfrac{{1}}{{{b}^2}}=\dfrac{{1}}{{{b*b}}}'),r'a^{-n}=\dfrac{1}{a^n}',instruction)
        if mode == 'reciprocal_base':
            q=rf'\left(\dfrac{{1}}{{{b}}}\right)^{{-1}}'
            return out(q,b,'A negative first power takes the reciprocal of the base.',steps1('Invert the fraction.',rf'\left(\dfrac{{1}}{{{b}}}\right)^{{-1}}={b}'),r'(a/b)^{-1}=b/a',instruction)
        if mode == 'zero_in_expression':
            q=rf'{b}^0+{m}^2'
            return out(q,1+m*m,'Evaluate the zero power and the square before adding.',steps1('Evaluate powers first.',rf'1+{m*m}={1+m*m}'),r'a^0=1\ (a\ne0)',instruction)
        if mode == 'negative_law_combo':
            q=rf'{b}^{{-{n}}}\times{b}^{n+1}'
            return out(q,b,'Add exponents with the same base, including negative exponents.',steps1('Add the signed exponents.',rf'{b}^{{-{n}+{n+1}}}={b}^1={b}'),r'a^ma^n=a^{m+n}',instruction)
        if mode == 'negative_fraction':
            q=rf'\left(\dfrac{{{b}}}{{{m}}}\right)^{{-1}}'
            return out(q,Fraction(m,b),'The exponent negative one reverses the numerator and denominator.',steps1('Take the reciprocal.',rf'\left(\dfrac{{{b}}}{{{m}}}\right)^{{-1}}=\dfrac{{{m}}}{{{b}}}'),r'(a/b)^{-1}=b/a',instruction)
        if mode == 'negative_power_of_power':
            q=rf'({b}^{{-{n}}})^{{-1}}'
            return out(q,b**n,'Multiply the two negative exponents to obtain a positive exponent.',steps1('Multiply the exponents.',rf'{b}^{{(-{n})(-1)}}={b}^{n}={b**n}'),r'(a^m)^n=a^{mn}',instruction)
        if mode == 'inverse_ratio':
            q=rf'\dfrac{{{b}^{{-{n}}}}}{{{b}^{{-{n+1}}}}}'
            return out(q,b,'Subtracting a more-negative exponent leaves exponent one.',steps1('Subtract the denominator exponent.',rf'{b}^{{(-{n})-(-{n+1})}}={b}^1={b}'),r'a^m\div a^n=a^{m-n}',instruction)
        q=rf'{b}^x=\dfrac{{1}}{{{b}^{n}}}'
        return out(q,-n,'The reciprocal of a positive exponent has the opposite exponent.',steps1('Convert the fraction to a negative power.',rf'\dfrac{{1}}{{{b}^{n}}}={b}^{{-{n}}}',rf'x=-{n}'),r'a^{-n}=\dfrac{1}{a^n}','Find x:')

    if skill == 'Calculations with Exponents':
        if mode == 'square_plus_cube':
            q=rf'{b}^2+{m}^3';v=b*b+m**3
            return out(q,v,'Calculate each power before adding.',steps1('Evaluate the powers.',rf'{b*b}+{m**3}={v}'),r'\text{Powers are evaluated before addition.}')
        if mode == 'power_multiply':
            q=rf'{b}^2\times{m}^2';v=b*b*m*m
            return out(q,v,'Square both numbers, then multiply.',steps1('Evaluate each square.',rf'{b*b}\times{m*m}={v}'),r'a^2b^2=(ab)^2')
        if mode == 'power_divide':
            q=rf'{b}^{n+1}\div{b}^{n}';v=b
            return out(q,v,'Subtract exponents of the same base.',steps1('Apply the quotient law.',rf'{b}^{{{n+1}-{n}}}={b}'),r'a^m\div a^n=a^{m-n}')
        if mode == 'zero_then_add':
            q=rf'({b}+{m})^0+{b}^2';v=1+b*b
            return out(q,v,'The nonzero bracket raised to zero equals one.',steps1('Evaluate powers before addition.',rf'1+{b*b}={v}'),r'a^0=1\ (a\ne0)')
        if mode == 'signed_bracket':
            q=rf'(-{b})^2-(-{b**2})';v=2*b*b
            return out(q,v,'Distinguish a negative base raised to a power from a negative number outside a power.',steps1('Evaluate the squared negative base.',rf'{b*b}-(-{b*b})={v}'),r'(-a)^2=a^2')
        if mode == 'combined_bodmas':
            q=rf'{b}^3-{m}\times{b}^2+{m}';v=b**3-m*b*b+m
            return out(q,v,'Evaluate exponents, multiply, then add and subtract.',steps1('Evaluate powers.',rf'{b**3}-{m}\times{b*b}+{m}',rf'{b**3}-{m*b*b}+{m}={v}'),r'\text{BODMAS}')
        if mode == 'root_and_exponent':
            q=rf'\sqrt{{{b*b}}}+{m}^3-{b}';v=m**3
            return out(q,v,'Take the principal square root and evaluate the cube.',steps1('Evaluate the root and the cube.',rf'{b}+{m**3}-{b}={v}'),r'\sqrt{a^2}=|a|')
        if mode == 'fraction_power_mix':
            q=rf'\dfrac{{{b}^{n+m}}}{{{b}^{m}}}-{m}^2';v=b**n-m*m
            return out(q,v,'Simplify the power quotient before subtracting the square.',steps1('Apply the quotient rule.',rf'{b}^{n}-{m*m}',rf'{b**n}-{m*m}={v}'),r'a^m\div a^n=a^{m-n}')
        if mode == 'negative_exponent_mix':
            q=rf'{b}^{{-2}}+\dfrac{{{m}}}{{{b*b}}}'
            v=Fraction(m+1,b*b)
            return out(q,v,'Convert the negative exponent into a fraction and add the numerators.',steps1('Write the negative exponent as a reciprocal.',rf'\dfrac{{1}}{{{b*b}}}+\dfrac{{{m}}}{{{b*b}}}=\dfrac{{{m+1}}}{{{b*b}}}',rf'={_exp_tex(v)}'),r'a^{-n}=\dfrac{1}{a^n}')
        q=rf'\dfrac{{({b}^{n})^{m}}}{{{b}^{n*m-k}}}';v=b**k
        return out(q,v,'Multiply exponents in the numerator and subtract the denominator exponent.',steps1('Simplify the exponents.',rf'{b}^{{{n*m}-({n*m-k})}}={b}^{k}',rf'={v}'),r'(a^m)^n=a^{mn}')

    if skill == 'Scientific Notation':
        instruction='Find the requested number:'
        if mode == 'integer_exponent':
            coeff=randint(1,9); q=rf'{coeff}\times10^x={coeff*10**n}'
            return out(q,n,'Count the places the decimal point shifts to the right.',steps1('Divide the number by the coefficient.',rf'{coeff*10**n}\div{coeff}=10^{n}',rf'x={n}'),r'a\times10^n','Find x:')
        if mode == 'decimal_exponent':
            coeff=randint(1,9);q=rf'{coeff}\times10^x={_exp_tex(Fraction(coeff,10**n))}'
            return out(q,-n,'A small positive decimal uses a negative power of ten.',steps1('Move the decimal point to the left.',rf'{coeff}\times10^{{-{n}}}=\dfrac{{{coeff}}}{{{10**n}}}',rf'x=-{n}'),r'10^{-n}=\dfrac{1}{10^n}','Find x:')
        if mode == 'expand_power':
            coeff=randint(2,8);q=rf'{coeff}\times10^{n}'
            return out(q,coeff*10**n,'A positive power of ten multiplies by ten repeatedly.',steps1('Evaluate the power of ten.',rf'{coeff}\times{10**n}={coeff*10**n}'),r'10^n=10\times\cdots\times10')
        if mode == 'digit_shift':
            coeff=randint(2,9); q=rf'{coeff*10**n}\div10^{n-1}'
            return out(q,coeff*10,'Dividing by a power of ten shifts the decimal point left.',steps1('Divide the power-of-ten factors.',rf'{coeff}\times10^{{{n}-{n-1}}}={coeff*10}'),r'10^a\div10^b=10^{a-b}')
        if mode == 'count_zeros':
            q=rf'10^{n+1}=1\underbrace{{00\ldots0}}_{{x\text{{ zeros}}}}'
            return out(q,n+1,'A positive whole-number power of ten contains as many zeros as its exponent.',steps1('Write the whole number.',rf'10^{n+1}={10**(n+1)}',rf'x={n+1}'),r'10^n=1\text{ followed by }n\text{ zeros}','Find x:')
        if mode == 'scientific_multiply':
            a=randint(2,4);c=randint(2,3);q=rf'({a}\times10^{n})({c}\times10^{m})'
            v=a*c*10**(n+m)
            return out(q,v,'Multiply coefficients and add the exponents of ten.',steps1('Group coefficients and equal bases.',rf'({a}\times{c})\times10^{{{n}+{m}}}',rf'={a*c}\times{10**(n+m)}={v}'),r'(a10^m)(b10^n)=ab10^{m+n}')
        if mode == 'scientific_divide':
            a=randint(2,6);q=rf'\dfrac{{{a*b}\times10^{n+m}}}{{{b}\times10^{m}}}'
            v=a*10**n
            return out(q,v,'Divide the coefficients and subtract the powers of ten.',steps1('Simplify the coefficients and powers.',rf'{a}\times10^{{{n+m}-{m}}}',rf'={a}\times{10**n}={v}'),r'10^m\div10^n=10^{m-n}')
        if mode == 'scientific_compare':
            q=rf'{b}\times10^{n+1}\div({b}\times10^{n})'
            return out(q,10,'Cancel the equal coefficients and subtract the exponents.',steps1('Divide the powers of ten.',rf'10^{{{n+1}-{n}}}=10'),r'10^m\div10^n=10^{m-n}')
        if mode == 'scientific_convert':
            q=rf'{b}\times10^x=\dfrac{{{b}}}{{{10**n}}}'
            return out(q,-n,'A decimal less than one has a negative exponent in scientific notation.',steps1('Express the reciprocal as a negative exponent.',rf'\dfrac{{{b}}}{{10^{n}}}={b}\times10^{{-{n}}}',rf'x=-{n}'),r'10^{-n}=\dfrac{1}{10^n}','Find x:')
        coeff=randint(12,39);q=rf'{coeff}\times10^{n} = a\times10^x\quad(1\le a<10)'
        return out(q,n+1,'Move one factor of ten from the coefficient into the exponent.',steps1('Rewrite the coefficient.',rf'{coeff}=\dfrac{{{coeff}}}{{10}}\times10',rf'{coeff}\times10^{n}=\dfrac{{{coeff}}}{{10}}\times10^{n+1}',rf'x={n+1}'),r'1\le a<10','Find x:')

    if skill == 'Solving Problems with Exponents':
        instruction='Without using a calculator, calculate:'
        if mode == 'doubling_cells':
            q=rf'{b}\times2^{n}'
            v=b*2**n
            return out(q,v,'Evaluate the power of two, then multiply by the coefficient.',steps1('Evaluate the power first.',rf'{b}\times2^{n}={b}\times{2**n}={v}'),r'a\times2^n',instruction,'Evaluate the exponent before multiplying.')
        if mode == 'square_tiles':
            q=rf'({b*3})^2'
            side=b*3;v=side*side
            return out(q,v,'Square the number inside the brackets.',steps1('Evaluate the square.',rf'{side}^2={side}\times{side}={v}'),r'a^2=a\times a',instruction,'Multiply the bracketed number by itself.')
        if mode == 'cube_boxes':
            q=rf'{b}^3'
            return out(q,b**3,'Evaluate the cube as repeated multiplication.',steps1('Calculate the third power.',rf'{b}^3={b}\times{b}\times{b}={b**3}'),r'a^3=a\times a\times a',instruction,'Multiply the base by itself three times.')
        if mode == 'tenfold_savings':
            q=rf'{b}\times10^{n}'
            v=b*10**n
            return out(q,v,'Evaluate the power of ten and multiply.',steps1('Calculate the power of ten.',rf'{b}\times10^{n}={b}\times{10**n}={v}'),r'a\times10^n',instruction,'Calculate the exponent first.')
        if mode == 'powers_of_two_seats':
            q=rf'{b}\times2^{n}+{m}'
            v=b*2**n+m
            return out(q,v,'Evaluate the power, multiply, then add.',steps1('Apply the order of operations.',rf'{b}\times{2**n}+{m}={b*2**n}+{m}={v}'),r'\text{Powers before multiplication and addition}',instruction,'Evaluate the power before multiplying and adding.')
        if mode == 'growth_reverse':
            q=rf'\dfrac{{{b*2**n}}}{{2^{n}}}'
            v=b
            return out(q,v,'Evaluate the power of two in the denominator, then divide.',steps1('Evaluate the denominator first.',rf'\dfrac{{{b*2**n}}}{{2^{n}}}=\dfrac{{{b*2**n}}}{{{2**n}}}={b}'),r'a\div2^n',instruction,'Use the power of two in the denominator.')
        if mode == 'network_nodes':
            q=rf'{b}\times{m}^{n}'
            v=b*m**n
            return out(q,v,'Evaluate the exponent, then multiply by the coefficient.',steps1('Evaluate the power.',rf'{b}\times{m}^{n}={b}\times{m**n}={v}'),r'a\times b^n',instruction,'Calculate the power before multiplying.')
        if mode == 'warehouse_cartons':
            q=rf'{b}\times{m}^2'
            v=b*m*m
            return out(q,v,'Square the second factor before multiplying.',steps1('Evaluate the square.',rf'{m}^2={m*m}',rf'{b}\times{m*m}={v}'),r'a\times b^2',instruction,'Calculate the exponent first.')
        if mode == 'bacteria_two_stage':
            q=rf'{b}\times3^{n}\times2'
            v=b*3**n*2
            return out(q,v,'Apply the order of operations: powers before multiplication.',steps1('Evaluate the exponent first.',rf'{b}\times3^{n}={b*3**n}',rf'{b*3**n}\times2={v}'),r'a\times3^n\times2',instruction,'Evaluate the power before multiplying the factors.')
        q=rf'{m}\times({b}\times10^{n})'
        v=b*10**n*m
        return out(q,v,'Calculate the power of ten, then multiply all factors.',steps1('Multiply the coefficients first.',rf'{m}\times({b}\times10^{n})={m*b}\times10^{n}={v}'),r'a\times(b\times10^n)',instruction,'Multiply the coefficients, then apply the power of ten.')
    raise ValueError(f'Unsupported Grade 9 exponent family: {skill}/{mode}')


def _exponent_true_false(level, skill):
                                                                             
    mode = _exp_mode(skill, level)                                        
    a = randint(2, 7)
    m = randint(2, 5)
    n = randint(2, 4)
    correct_statement = choice([True, False])
    offset = choice([-2, -1, 1, 2])
                                                                                      
    structures = [
        (rf'{a}^{m}\\times {a}^{n}={a}^{{{m+n if correct_statement else m+n+offset}}}',
         rf'{a}^{m}\\times {a}^{n}={a}^{{{m+n}}}',
         'When multiplying powers with the same base, add their exponents.',
         r'a^m\\times a^n=a^{m+n}'),
        (rf'\\frac{{{a}^{m+n}}}{{{a}^{n}}}={a}^{{{m if correct_statement else m+offset}}}',
         rf'\\frac{{{a}^{m+n}}}{{{a}^{n}}}={a}^{{{m}}}',
         'When dividing powers with the same base, subtract their exponents.',
         r'\\frac{a^m}{a^n}=a^{m-n}'),
        (rf'({a}^{m})^{{{n}}}={a}^{{{m*n if correct_statement else m*n+offset}}}',
         rf'({a}^{m})^{{{n}}}={a}^{{{m*n}}}',
         'When raising a power to another power, multiply the exponents.',
         r'(a^m)^n=a^{mn}'),
        (rf'{a}^{{-{m}}}=\\frac{{1}}{{{a}^{{{m if correct_statement else m+offset}}}}}',
         rf'{a}^{{-{m}}}=\\frac{{1}}{{{a}^{{{m}}}}}',
         'A negative exponent represents the reciprocal of the corresponding positive power.',
         r'a^{-m}=\\frac{1}{a^m}'),
        (rf'{a}^0={1 if correct_statement else a}',
         rf'{a}^0=1',
         'Every nonzero base raised to zero equals one.',
         r'a^0=1\\ (a\\ne0)'),
    ]
    claim, corrected, explanation, formula = structures[randint(0, len(structures)-1)]
                                                                                
    claim, corrected, formula = (s.replace('\\\\','\\') for s in (claim, corrected, formula))
    question = claim
    answer = r'\\text{True}' if correct_statement else r'\\text{False}'
    answer = answer.replace('\\\\','\\')
    steps = [
        'Check the statement using the relevant exponent law.', mathjax(corrected),
        'Compare the given statement with the correct rule.',
        mathjax(r'\\text{The statement is ' + ('true' if correct_statement else 'false') + r'.}'),
    ]
    steps = [s.replace('\\\\','\\') if isinstance(s,str) else s for s in steps]
    private = {
        'answer':answer, 'answer_mathjax':mathjax(answer),
        'solution':sections(question,formula,explanation,steps,answer),
        'display_type':'true_false',
        'mcq_options':[
            {'value':'A','mathjax':mathjax(r'\\text{True}'.replace('\\\\','\\')), 'label':'True'},
            {'value':'B','mathjax':mathjax(r'\\text{False}'.replace('\\\\','\\')), 'label':'False'},
        ],
        'correct_choice':'A' if correct_statement else 'B',
    }
    return question, 'State if the following statement is True or False:', 'mcq', int(correct_statement), private, 'Use an exponent law to check both sides before deciding.'


def _symbolic_exponent_mcq(level, skill):
                                                                                
    m, n, k = randint(3, 7), randint(2, 5), randint(2, 3)
    if skill == 'Zero and Negative Exponents':
        power = randint(2, 4)
        q = rf'(ab)^{{-{power}}}'
        answer = rf'\\frac{{1}}{{a^{power}b^{power}}}'
        distractors = [
            rf'\\frac{{1}}{{a^{power}b}}',
            rf'\\frac{{1}}{{ab^{power}}}',
            rf'\\frac{{1}}{{ab}}',
            rf'a^{power}b^{power}',
            rf'\\frac{{1}}{{a^{power+1}b^{power+1}}}',
        ]
        formula = r'(ab)^{-n}=\\frac{1}{a^n b^n}'
        reason = 'The negative power makes the product a reciprocal, and the exponent applies to both factors.'
        steps = ['Apply the negative exponent law to the entire product.', mathjax(formula.replace('\\\\','\\')),
                 'Replace n with the exponent from the question.', mathjax(answer.replace('\\\\','\\'))]
    elif skill == 'Laws of Exponents' and level == 'advanced':
        a, b = m+randint(1, 3), n+randint(1, 3)
        c, d = randint(1, m-1), randint(1, n-1)
        q = rf'\\frac{{x^{a}y^{b}}}{{x^{c}y^{d}}}'
        correct = (a-c, b-d)
        wrong = [(a+c,b+d),(a-c,b+d),(a+c,b-d),(a-c+1,b-d),(a-c,b-d+1),(a-c-1,b-d)]
        distractors = [rf'x^{{{u}}}y^{{{v}}}' for u,v in dict.fromkeys(wrong) if (u,v)!=correct][:5]
        answer = rf'x^{{{correct[0]}}}y^{{{correct[1]}}}'
        formula = r'\\frac{x^m y^n}{x^p y^q}=x^{m-p}y^{n-q}'
        reason = 'Subtract the exponents of like bases independently.'
        steps = ['Subtract the powers of x and y separately.',
                 mathjax(rf'x^{{{a}-{c}}}y^{{{b}-{d}}}'),
                 'Evaluate each exponent.',mathjax(answer)]
    else:
        q = rf'(a^{m}b^{n})^{k}'
        answer = rf'a^{{{m*k}}}b^{{{n*k}}}'
        pairs = [(m+k,n+k),(m*k,n),(m,n*k),(m*k+1,n*k),(m*k,n*k+1),(m*k-1,n*k-1)]
        distractors = [rf'a^{{{u}}}b^{{{v}}}' for u,v in dict.fromkeys(pairs) if (u,v)!=(m*k,n*k)][:5]
        formula = r'(a^m b^n)^p=a^{mp}b^{np}'
        reason = 'The outside exponent multiplies the exponents of both factors.'
        steps = ['Multiply both exponents inside the brackets by the outside exponent.',
                 mathjax(rf'a^{{{m}\\times{k}}}b^{{{n}\\times{k}}}'.replace('\\\\','\\')),
                 'Calculate the resulting powers.',mathjax(answer)]
    q, answer, formula = (x.replace('\\\\','\\') for x in (q,answer,formula))
    distractors = [x.replace('\\\\','\\') for x in distractors]
    assert len(set([answer]+distractors)) == 6
    candidates = [answer]+distractors
    shuffle(candidates)
    private = {
        'answer':answer, 'answer_mathjax':mathjax(answer),
        'solution':sections(q,formula,reason,steps,answer),
        'display_type':'mcq',
        'mcq_options':[{'value':letter,'mathjax':mathjax(candidate)} for letter,candidate in zip('ABCDEF',candidates)],
        'correct_choice':'ABCDEF'[candidates.index(answer)],
    }
    return q, 'Simplify and leave your answer with positive exponents:', 'mcq', 0, private, 'Use the laws of exponents for each base. Check signs and brackets.'


def _generate_exponents(level, skill, question_type):
    if question_type == 'true_false':
        return _exponent_true_false(level, skill)
    if question_type == 'mcq' and skill in ('Laws of Exponents', 'Zero and Negative Exponents', 'Calculations with Exponents') and randint(0, 1):
        return _symbolic_exponent_mcq(level, skill)
    mode = _exp_mode(skill, level)
    q, instruction, value, formula, reason, steps, hint = _exp_question(skill, mode, level)
    value = Fraction(value)
    result = int(value) if value.denominator == 1 else value
    answer = _exp_tex(value)
    private = {
        'answer': answer,
        'answer_mathjax': mathjax(answer),
        'solution': sections(q, formula, reason, steps, answer),
    }
    kind = 'integer' if value.denominator == 1 else 'fraction'
    if question_type in ('mcq', 'dropdown'):
        private['display_type'] = 'dropdown' if question_type == 'dropdown' else 'mcq'
        candidates = [value]
        offsets = [Fraction(i) for i in (-12, -10, -5, -3, -2, -1, 1, 2, 3, 5, 10, 12)]
                                                                                                      
        if value.denominator > 1:
            offsets += [Fraction(i, value.denominator) for i in (-3, -2, -1, 1, 2, 3)]
            offsets += [Fraction(i, value.denominator*2) for i in (-1, 1)]
        shuffle(offsets)
        for offset in offsets:
            item = value + offset
            if item != value and item not in candidates:
                candidates.append(item)
            if len(candidates) == 6: break
        shuffle(candidates)
        private['mcq_options'] = [
            {'value': letter, 'mathjax': mathjax(_exp_tex(candidate)), 'label': _exp_tex(candidate).replace(r'\dfrac', '').replace('{','').replace('}','') if candidate.denominator == 1 else f'{candidate.numerator}/{candidate.denominator}'}
            for letter, candidate in zip('ABCDEF', candidates)
        ]
        private['correct_choice'] = 'ABCDEF'[candidates.index(value)]
        kind = 'mcq'
    return q, instruction, kind, result, private, hint

_FUNCTION_FAMILIES = {'Tables of Values': ['missing_output', 'missing_input', 'extend_table', 'negative_rule', 'rule_value'], 'Flow Diagrams': ['find_output', 'find_input', 'reverse_rule', 'negative_input', 'mixed_output']}
_FUNCTION_LOCK = Lock()
_FUNCTION_DECKS = {}

def _function_mode(skill, level):
    with _FUNCTION_LOCK:
        key = (skill, level)
        if not _FUNCTION_DECKS.get(key):
            values = list(_FUNCTION_FAMILIES[skill])
            shuffle(values)
            _FUNCTION_DECKS[key] = values
        return _FUNCTION_DECKS[key].pop()

_FUNCTION_DIAGRAM_CONTEXT = ContextVar('_FUNCTION_DIAGRAM_CONTEXT', default=None)

def _diagram_text(value):
    return _svg_escape(str(value))

def _diagram_register(tex, svg):
    bucket = _FUNCTION_DIAGRAM_CONTEXT.get()
    if bucket is not None:
        bucket.append((tex, svg))
    return tex

def _function_table(xs, ys, blank=-1):
    heads = ' & '.join(str(v) for v in xs)
    cells = ' & '.join(r'\square' if i == blank else str(v) for i, v in enumerate(ys))
    tex = rf'\begin{{array}}{{|c|{"|c"*len(xs)}|}}\hline x&{heads}\\\hline y&{cells}\\\hline\end{{array}}'
    count = len(xs) + 1
    step = 86 if count < 6 else 72
    width = count * step + 20
    height = 118
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" aria-label="Table of input and output values" style="max-width:100%;height:auto">', '<rect width="100%" height="100%" fill="white"/>']
    for i in range(count+1):
        xx = 10 + i*step
        parts.append(f'<path d="M{xx} 10V108" stroke="#222" stroke-width="1.5"/>')
    for yy in (10,59,108):
        parts.append(f'<path d="M10 {yy}H{10+count*step}" stroke="#222" stroke-width="1.5"/>')
    for row, values in enumerate((['x',*xs], ['y',*[('?' if i == blank else v) for i,v in enumerate(ys)]])):
        for col, value in enumerate(values):
            xx = 10 + col*step + step/2
            yy = 43 if row == 0 else 92
            parts.append(f'<text x="{xx:g}" y="{yy}" text-anchor="middle" font-family="Times New Roman,serif" font-size="22" fill="#111">{_diagram_text(value)}</text>')
    parts.append('</svg>')
    return _diagram_register(tex, ''.join(parts))

_FLOW_STYLE_LOCK = Lock()
_FLOW_STYLE_COUNTER = {}

def _next_flow_style(level):
    with _FLOW_STYLE_LOCK:
        current = _FLOW_STYLE_COUNTER.get(level, 0)
        _FLOW_STYLE_COUNTER[level] = current + 1
        return 'algebraic' if current % 2 == 0 else 'two_step'

def _function_flow_svg(x, a, b, square=False, hidden=False, missing_input=False, style='two_step', missing_index=2):
    values = [x-2,x-1,x,x+1,x+2]
    rows = [36,74,112,150,188]
    algebraic = style == 'algebraic'
    width = 620
    pieces = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} 224" role="img" aria-label="Five-input mathematical flow diagram" style="max-width:100%;height:auto">', '<rect width="100%" height="100%" fill="white"/>', '<defs><marker id="flow-arrow-9" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#202020"/></marker></defs>']
    if algebraic:
        pieces.append('<rect x="204" y="73" width="190" height="78" rx="8" fill="white" stroke="#202020" stroke-width="1.7"/>')
        rule = f'{a}x {"+" if b>=0 else "−"} {abs(b)}'
        pieces.append(f'<text x="299" y="119" text-anchor="middle" font-family="Georgia,serif" font-size="25" fill="#111">{_diagram_text(rule)}</text>')
        left = 204
        right = 394
    else:
        pieces.extend(['<rect x="155" y="78" width="116" height="68" rx="8" fill="white" stroke="#202020" stroke-width="1.7"/>','<rect x="349" y="78" width="116" height="68" rx="8" fill="white" stroke="#202020" stroke-width="1.7"/>'])
        pieces.append(f'<text x="213" y="118" text-anchor="middle" font-family="Georgia,serif" font-size="25" fill="#111">× {a}</text>')
        pieces.append(f'<text x="407" y="118" text-anchor="middle" font-family="Georgia,serif" font-size="25" fill="#111">{"+" if b>=0 else "−"} {abs(b)}</text>')
        pieces.append('<path d="M271 112H349" stroke="#202020" stroke-width="1.6" fill="none" marker-end="url(#flow-arrow-9)"/>')
        left=155
        right=465
    for i,(v, yy) in enumerate(zip(values,rows)):
        input_text = '?' if missing_input and i == missing_index else v
        output = a*v+b
        output_text = output if missing_input or i != missing_index else '?'
        pieces.append(f'<text x="38" y="{yy+6}" text-anchor="middle" font-family="Georgia,serif" font-size="18" fill="#111">{_diagram_text(input_text)}</text>')
        pieces.append(f'<text x="579" y="{yy+6}" text-anchor="middle" font-family="Georgia,serif" font-size="18" fill="#111">{_diagram_text(output_text)}</text>')
        ly=88+i*12
        pieces.append(f'<path d="M64 {yy}L{left-2} {ly}" stroke="#202020" stroke-width="1.2" fill="none" marker-end="url(#flow-arrow-9)"/>')
        pieces.append(f'<path d="M{right+2} {ly}L548 {yy}" stroke="#202020" stroke-width="1.2" fill="none" marker-end="url(#flow-arrow-9)"/>')
    pieces.append('</svg>')
    return ''.join(pieces)

def _function_flow(x, a, b, two=True, square=False, hidden=False, missing_input=False, style=None, missing_index=None):
    if missing_index is None:
        missing_index=randint(0,4)
    if style is None:
        style='two_step'
    missing_value = x-2+missing_index
    start = r'\boxed{\square}' if missing_input else rf'\boxed{{{missing_value}}}'
    end = rf'\boxed{{{a*missing_value+b}}}' if missing_input else r'\boxed{\square}'
    if style == 'algebraic':
        sign = '+' if b >= 0 else '-'
        tex=rf'{start}\xrightarrow{{{a}x{sign}{abs(b)}}}{end}'
    else:
        sign = '+' if b >= 0 else '-'
        tex=rf'{start}\xrightarrow{{\times {a}}}\boxed{{{a*missing_value}}}\xrightarrow{{{sign}{abs(b)}}}{end}'
    return _diagram_register(tex,_function_flow_svg(x,a,b,square,hidden,missing_input,style,missing_index))

def _function_construct(skill, mode, level):
    advanced = level == 'advanced'
    a = randint(2, 8 if advanced else 6)
    b = randint(3, 17 if advanced else 10)
    x = choice([-5,-4,-3,-2,1,2,3,4,5,6,7]) if advanced else randint(1, 9)
    rule = rf'y={a}x+{b}'
    formula = rule
    intro = 'Determine the required value:'
    reason = 'Use the given relationship to calculate the corresponding input or output.'
    hint = 'Identify the rule connecting each input to its output.'
    rows = []
    answer = a*x+b
    show = lambda t: mathjax(t)
    if skill == 'Input and Output Values':
        if mode == 'square_rule':
            answer = x*x+b
            formula = rf'y=x^2+{b}'
        elif mode == 'subtract_rule':
            answer = a*x-b
            formula = rf'y={a}x-{b}'
        elif mode == 'reverse_linear':
            answer = x
            intro = 'The rule is given. Determine the input value:'
            q = rf'y={a}x+{b},\quad y={a*x+b}'
            rows = ['Subtract the constant from the given output.',show(rf'{a}x={a*x+b}-{b}={a*x}'),'Divide by the coefficient of x.',show(rf'x=\frac{{{a*x}}}{{{a}}}={x}')]
            return q, intro, answer, formula, 'Work backwards from the output by reversing the two operations.', rows, 'Reverse the final operation first.'
        elif mode == 'input_comparison':
            second = x+2
            answer = a*second+b-(a*x+b)
            q=rf'x_1={x},\quad x_2={second},\quad {rule}'
            intro='Determine how much the output increases when the input changes from the first value to the second:'
            rows=['Calculate both outputs.',show(rf'y_1={a}({x})+{b}={a*x+b}'),show(rf'y_2={a}({second})+{b}={a*second+b}'),'Find the difference between the outputs.',show(rf'{a*second+b}-({a*x+b})={answer}')]
            return q,intro,answer,formula,'The required increase is the difference between the two outputs.',rows,'Find each output, then subtract.'
        elif mode == 'two_operations':
            intro='Study the flow diagram and calculate the output:'
            q=_function_flow(x,a,b)
            rows=['Multiply the input by the given factor.',show(rf'{a}\times({x})={a*x}'),'Add the constant.',show(rf'{a*x}+{b}={answer}')]
            return q,intro,answer,formula,'Follow the arrows in the correct order.',rows,'Follow both boxes from left to right.'
        else:
            intro='Use the given formula to determine the output when the input is shown:'
        q=rf'{formula},\quad x={x}'
        rows=['Substitute the given input into the formula.',show(rf'y={formula.split("=")[1].replace("x",rf"({x})")}'),'Calculate the output.',show(rf'y={answer}')]
        return q,intro,answer,formula,reason,rows,hint
    if skill == 'Flow Diagrams':
        if mode in ('missing_input','inverse_flow'):
            y = a*x+b
            q=rf'\boxed{{\square}}\xrightarrow{{\times {a}}}\boxed{{{a*x}}}\xrightarrow{{+{b}}}\boxed{{{y}}}'
            answer=x
            intro='Study the flow diagram. Determine the missing input:'
            rows=['Subtract the last added value from the output.',show(rf'{y}-{b}={a*x}'),'Divide by the multiplying factor.',show(rf'{a*x}\div {a}={x}')]
            return q,intro,answer,formula,'Use inverse operations in reverse order to find the input.',rows,'Start at the output and reverse both arrows.'
        if mode=='flow_comparison':
            x2=x+3
            q=rf'\begin{{array}}{{c}}{_function_flow(x,a,b)}\\[8pt]{_function_flow(x2,a,b)}\end{{array}}'
            answer=a*3
            intro='Study the two flow diagrams. Determine the difference between their outputs:'
            rows=['Calculate the output of each flow.',show(rf'{a}({x})+{b}={a*x+b}'),show(rf'{a}({x2})+{b}={a*x2+b}'),'Subtract the smaller output from the larger.',show(rf'{a*x2+b}-({a*x+b})={answer}')]
            return q,intro,answer,formula,'Both input values follow the same rule.',rows,'Compare the two output values.'
        if mode=='operation_order':
            q=rf'{_function_flow(x,a,b)}\quad \text{{and}}\quad \boxed{{{x}}}\xrightarrow{{+{b}}}\boxed{{{x+b}}}\xrightarrow{{\times {a}}}\boxed{{{a*(x+b)}}}'
            answer=a*(x+b)-(a*x+b)
            intro='Determine the difference between the outputs of the two flow diagrams:'
            rows=['Calculate the output of the first flow.',show(rf'{a}({x})+{b}={a*x+b}'),'Calculate the output of the second flow.',show(rf'{a}({x}+{b})={a*(x+b)}'),'Find the difference.',show(rf'{a*(x+b)}-({a*x+b})={answer}')]
            return q,intro,answer,r'\text{BODMAS}', 'The order of operations changes the result.',rows,'Follow each diagram in its own indicated order.'
        if mode=='one_box':
            q=_function_flow(x,a,b,two=False,hidden=True)
        else:
            q=_function_flow(x,a,b,hidden=True)
        intro='Complete the flow diagram by determining the missing output:'
        rows=['Apply the multiplication to the input.',show(rf'{a}\times({x})={a*x}'),'Add the second value.',show(rf'{a*x}+{b}={a*x+b}')]
        return q,intro,answer,formula,'Apply the operations in the direction of the arrows.',rows,'Follow the arrows from input to output.'
    if skill == 'Tables of Values':
        xs=[x,x+1,x+2,x+3]
        if mode=='fill_quadratic':
            ys=[v*v+b for v in xs]
            formula=rf'y=x^2+{b}'
        elif mode=='mixed_sign_table':
            xs=[-3,-1,1,3]
            ys=[a*v+b for v in xs]
        elif mode=='compare_rows':
            xs=[x,x+1,x+2,x+3]
            ys=[a*v+b for v in xs]
            q=rf'{_function_table(xs,ys)}\qquad y={a}x+{b}'
            answer=ys[-1]-ys[0]
            intro='Study the table. Calculate the difference between the first and last output values:'
            rows=['Read the first and last outputs.',show(rf'{ys[-1]}-({ys[0]})'),'Calculate the difference.',show(str(answer))]
            return q,intro,answer,formula,'The requested difference uses two known outputs.',rows,'Identify the two outputs specified.'
        elif mode=='find_input':
            ys=[a*v+b for v in xs]
            target=randint(0,3)
            answer=xs[target]
            q=rf'y={a}x+{b},\qquad {_function_table(xs,ys)}\qquad y={ys[target]}'
            intro='Study the table and determine the input corresponding to the given output:'
            rows=['Subtract the constant from the given output.',show(rf'{ys[target]}-{b}={a*answer}'),'Divide by the coefficient.',show(rf'\frac{{{a*answer}}}{{{a}}}={answer}')]
            return q,intro,answer,formula,'The input and output are linked by the given formula.',rows,'Work backwards from the given output.'
        else:
            ys=[a*v+b for v in xs]
        missing=randint(0,3)
        answer=ys[missing]
        q=rf'y={formula.split("=")[1]},\qquad {_function_table(xs,ys,blank=missing)}'
        intro='Complete the table by determining the missing output value:'
        rows=['Identify the input in the missing column.',show(rf'x={xs[missing]}'),'Substitute the input into the rule.',show(rf'y={xs[missing]}^2+{b}={answer}' if mode=='fill_quadratic' else rf'y={a}({xs[missing]})+{b}={answer}')]
        return q,intro,answer,formula,'Each table column matches one input to one output.',rows,'Use the input at the top of the blank column.'
    if skill == 'Finding the Rule':
        xs=[1,2,3,4]
        if mode=='square_pattern':
            ys=[v*v+b for v in xs]
            answer=5*5+b
            formula=rf'y=x^2+{b}'
        elif mode=='constant_ratio':
            ys=[a*v for v in xs]
            answer=5*a
            formula=rf'y={a}x'
        elif mode=='decreasing_rule':
            ys=[b-a*v for v in xs]
            answer=b-5*a
            formula=rf'y={b}-{a}x'
        elif mode=='rule_from_pairs':
            ys=[a*v+b for v in xs]
            answer=a
            intro='Study the input-output pairs. Determine the coefficient of x in the linear rule:'
            q=_function_table(xs,ys)
            rows=['Find the change in output for an increase of one input unit.',show(rf'{ys[1]}-{ys[0]}={a}'),'The coefficient is the constant difference.',show(rf'y={a}x+{b}')]
            return q,intro,answer,formula,'The coefficient of x is the output change per unit increase in input.',rows,'Compare adjacent columns.'
        else:
            ys=[a*v+b for v in xs]
            answer=5*a+b
        q=_function_table(xs,ys)
        intro='Study the table, identify the pattern and determine the output when the input is 5:'
        rows=['Determine the rule from the values.',show(formula),'Substitute x=5.',show(rf'y={answer}')]
        return q,intro,answer,formula,'Use the pattern shown by the known input-output pairs.',rows,'Look at how the outputs change when inputs increase.'
    if skill=='Formulae and Equations':
        if mode in ('equation_input','same_output'):
            answer=x
            y=a*x+b
            q=rf'{a}x+{b}={y}'
            intro='Determine the value of x that makes the equation true:'
            rows=['Subtract the constant from both sides.',show(rf'{a}x={y}-{b}={a*x}'),'Divide both sides by the coefficient.',show(rf'x={x}')]
            return q,intro,answer,formula,'Solve for the unknown input using inverse operations.',rows,'Undo addition, then multiplication.'
        if mode=='build_formula':
            q=rf'\boxed{{x}}\xrightarrow{{\times {a}}}\boxed{{{a}x}}\xrightarrow{{+{b}}}\boxed{{y}}'
            answer=a
            intro='Study the flow diagram. Determine the coefficient of x in the corresponding formula:'
            rows=['Write the input-output relationship.',show(formula),'Read the coefficient of x.',show(str(a))]
            return q,intro,answer,formula,'The multiplication factor is the coefficient of the variable.',rows,'Look at the first arrow.'
        if mode=='verify_equation':
            answer=a*x+b
            q=rf'y={a}x+{b},\quad x={x}'
            intro='Determine the value of y for the given input:'
        else:
            q=rf'{rule},\quad x={x}'
            intro='Use the formula to calculate y:'
        rows=['Substitute the given x value.',show(rf'y={a}({x})+{b}'),'Calculate.',show(rf'y={answer}')]
        return q,intro,answer,formula,'A formula specifies the operation applied to each input.',rows,'Substitute the input into the formula.'
    if skill=='Equivalent Representations':
        if mode=='same_rule_comparison':
            q=rf'y={a}(x+{b})\quad\text{{and}}\quad y={a}x+{a*b}'
            answer=1
            intro='Determine whether the two rules represent the same relationship. Enter 1 for yes or 0 for no:'
            rows=['Expand the first formula.',show(rf'{a}(x+{b})={a}x+{a*b}'),'Compare the result with the second formula.',show(rf'{a}x+{a*b}={a}x+{a*b}')]
            return q,intro,answer,r'a(b+c)=ab+ac','Equivalent rules give the same output for every input.',rows,'Expand the brackets and compare.'
        if mode=='equivalence_check':
            q=rf'y={a}(x+{b})\quad\text{{and}}\quad y={a}x+{b}'
            answer=0
            intro='Determine whether the two rules represent the same relationship. Enter 1 for yes or 0 for no:'
            rows=['Expand the first formula.',show(rf'{a}(x+{b})={a}x+{a*b}'),'Compare the constant terms.',show(rf'{a*b}\ne {b}')]
            return q,intro,answer,r'a(b+c)=ab+ac','Different constant terms make the two rules different.',rows,'Expand brackets and compare the constant terms.'
        if mode=='verbal_to_formula':
            q=rf'\text{{Multiply the input by {a} and add {b}.}}'
            answer=a*x+b
            intro=f'Use the verbal rule to determine the output when the input is {x}:'
        elif mode=='matching_pair':
            answer=a*x+b
            q=rf'{_function_flow(x,a,b)}'
            intro='Use the flow diagram to determine the output:'
        else:
            q=rf'{_function_table([1,2,3],[a+b,2*a+b,3*a+b])}'
            intro=f'The table represents a linear rule. Determine the output when the input is {x}:'
        rows=['Identify the common rule connecting input and output.',show(formula),'Substitute the input value.',show(rf'y={a}({x})+{b}={answer}')]
        return q,intro,answer,formula,'Tables, flow diagrams and verbal descriptions can represent one rule.',rows,'Translate the representation into a formula.'
    if skill=='Missing Inputs and Outputs':
        if mode in ('unknown_input','two_step_inverse','inverse_square'):
            if mode=='inverse_square':
                x=randint(2,8)
                answer=x
                q=rf'x^2={x*x},\quad x>0'
                intro='Determine the positive input x:'
                formula=r'x=\sqrt{y}'
                rows=['Find the positive square root.',show(rf'x=\sqrt{{{x*x}}}={x}')]
                return q,intro,answer,formula,'The positive square root reverses squaring.',rows,'Find the number whose square is the output.'
            answer=x
            q=_function_flow(x,a,b,missing_input=True)
            intro='Calculate the missing input in the flow diagram:'
            rows=['Subtract the final addition.',show(rf'{a*x+b}-{b}={a*x}'),'Divide by the multiplying factor.',show(rf'{a*x}\div{a}={x}')]
            return q,intro,answer,formula,'Reverse the two steps from the output back to the input.',rows,'Undo the operations from right to left.'
        xs=[x,x+1,x+2]
        ys=[a*t+b for t in xs]
        missing=randint(0,2)
        q=_function_table(xs,ys,missing)
        answer=ys[missing]
        intro='Determine the missing output in the table:'
        rows=['Read the matching input.',show(rf'x={xs[missing]}'),'Apply the linear rule.',show(rf'{a}({xs[missing]})+{b}={answer}')]
        return q,intro,answer,formula,'Every input has an output determined by the same rule.',rows,'Determine the rule from the completed columns.'
    context = {
        'taxi_fare':('A taxi charges a fixed booking fee of R{b} and R{a} for every kilometre travelled.', 'Calculate the fare for a journey of {x} km.', 'R'),
        'printing_cost':('A printing shop charges R{b} for setup and R{a} for each page printed.', 'Calculate the total cost of printing {x} pages.', 'R'),
        'water_tank':('A water tank initially contains {b} litres. A pump adds {a} litres every minute.', 'How many litres are in the tank after {x} minutes?', 'litres'),
        'tickets':('An event organiser has already sold {b} tickets. A further {a} tickets are sold every hour.', 'How many tickets have been sold after {x} hours?', 'tickets'),
        'savings':('A learner has saved R{b} and saves another R{a} every week.', 'How much money has been saved after {x} weeks?', 'R'),
        'perimeter':('A rectangle has a fixed width of {b} cm and a length that is {a} times the input x.', 'Determine the perimeter when x is {x}.', 'cm'),
        'mobile_data':('A mobile service charges a fixed fee of R{b} and R{a} for each unit of data used.', 'Calculate the bill for {x} units of data.', 'R'),
        'delivery_charge':('A delivery service charges R{b} as a base fee and R{a} per kilometre.', 'Calculate the delivery fee for {x} km.', 'R'),
    }
    stem, query, unit=context[mode]
    x=randint(2,9)
    q=rf'\begin{{array}}{{l}}\text{{{stem.format(a=a,b=b,x=x)}}}\\\text{{{query.format(x=x)}}}\end{{array}}'
    answer=a*x+b if mode!='perimeter' else 2*(a*x+b)
    formula=rule if mode!='perimeter' else rf'P=2({a}x+{b})'
    rows=['Write the formula for the situation.',show(formula),'Substitute the given value.',show(rf'{a}({x})+{b}={a*x+b}' if mode!='perimeter' else rf'P=2({a*x}+{b})={answer}')]
    return q,'Solve the following problem:',answer,formula,'Translate the situation into an input-output rule, then substitute.',rows,'Identify the fixed amount and the amount that changes with the input.'

def _function_rule_choice(skill, level, question_type):
    a=randint(2,7 if level=='foundation' else 10)
    b=randint(3,14)
    inputs=[1,2,3,4]
    outputs=[a*x+b for x in inputs]
    correct=rf'y={a}x+{b}'
    alternatives=[(a+1,b),(a-1,b),(a,b+2),(a,b-2),(b,a),(a,-b),(a+2,b-1),(a-2,b+1)]
    options=[correct]
    for slope,constant in alternatives:
        expr=rf'y={slope}x{constant:+d}'
        if (slope,constant)!=(a,b) and expr not in options:
            options.append(expr)
        if len(options)==6:break
    assert len(options)==6
    shuffle(options)
    if skill=='Finding the Rule':
        q=_function_table(inputs,outputs)
        instruction='Study the table and select the general formula that represents the relationship:'
    else:
        q=rf'{_function_flow(2,a,b)}\qquad {_function_table(inputs,outputs)}'
        instruction='The flow diagram and table represent the same relationship. Select its general formula:'
    steps=['Determine the change in output as x increases by one.',mathjax(rf'{outputs[1]}-{outputs[0]}={a}'),'Use an input-output pair to determine the constant.',mathjax(rf'{outputs[0]}-{a}({inputs[0]})={b}'),'Write the rule.',mathjax(correct)]
    private={'answer':correct,'answer_mathjax':mathjax(correct),'solution':sections(q,rf'y=mx+c','The coefficient is the constant change in output; the constant is found by substitution.',steps,correct),'display_type':question_type,'mcq_options':[{'value':letter,'mathjax':mathjax(v),'label':v} for letter,v in zip('ABCDEF',options)],'correct_choice':'ABCDEF'[options.index(correct)]}
    return q,instruction,'mcq',0,private,'Find the change in output, then use a known pair to determine the constant.'

def _function_generate_core(level, skill, question_type=None):
    mode=_function_mode(skill,level)
    advanced=level=='advanced'
    a=randint(3,9) if advanced else randint(2,6)
    b=randint(-15,15) if advanced else randint(2,12)
    x=randint(-7,8) if advanced else randint(1,8)
    show=lambda expr: mathjax(expr)
    formula=rf'y={a}x{b:+d}'
    hint='Study the matching input and output values. Use the same rule throughout.'
    if skill=='Tables of Values':
        if mode=='missing_input':
            xs=[x+i for i in range(4)]
            ys=[a*v+b for v in xs]
            missing=randint(0,3)
            answer=xs[missing]
            heads=['?' if i==missing else v for i,v in enumerate(xs)]
            q=_function_table(heads,ys)
            instruction='Study the table. Determine the missing input value.'
            claim_context='missing_input'
            rows=['Find the rule from the completed input-output pairs.',show(formula),'Work backwards from the output in the missing column.',show(rf'x=\frac{{{ys[missing]}-({b})}}{{{a}}}={answer}')]
            hint='Start with an output and reverse the operations to find its input.'
        elif mode=='extend_table':
            xs=[x+i for i in range(4)]
            ys=[a*v+b for v in xs]
            target=x+4
            answer=a*target+b
            q=_function_table(xs,ys)
            instruction=f'Study the table. Determine the output when the input is {target}.'
            claim_context='extended_output'
            claimed_input=target
            rows=['Compare successive output values.',show(rf'{ys[1]}-({ys[0]})={a}'),'Determine the rule and extend the pattern.',show(formula),show(rf'y={a}({target})+({b})={answer}')]
            hint='Find the difference between consecutive outputs, then extend the table.'
        elif mode=='rule_value':
            xs=[1,2,3,4]
            ys=[a*v+b for v in xs]
            answer=a
            q=_function_table(xs,ys)
            instruction='Study the table. By how much does the output increase when the input increases by 1?'
            claim_context='constant_change'
            rows=['Subtract two consecutive outputs.',show(rf'{ys[1]}-({ys[0]})={answer}'),'Check that the same change occurs between the other columns.',show(rf'{ys[2]}-({ys[1]})={answer}')]
            hint='Compare two adjacent columns, then check the next pair.'
        else:
            if mode=='negative_rule':
                a=-randint(2,6)
                formula=rf'y={a}x{b:+d}'
            xs=[x+i for i in range(4)]
            ys=[a*v+b for v in xs]
            missing=randint(0,3)
            answer=ys[missing]
            q=_function_table(xs,ys,blank=missing)
            instruction='Complete the table by calculating the missing output value.'
            claim_context='missing_output'
            rows=['Identify the input in the column with the missing output.',show(rf'x={xs[missing]}'),'Determine the relationship from the completed columns.',show(formula),'Substitute the input.',show(rf'y={a}({xs[missing]})+({b})={answer}')]
            hint='Compare the completed input-output pairs to determine the rule.'
        reason='The same relationship connects every input with its corresponding output.'
    else:
        if mode=='negative_input':
            x=-randint(2,8)
        missing_index=randint(0,4)
        selected_x=x-2+missing_index
        selected_y=a*selected_x+b
        style=_next_flow_style(level)
        if mode in ('find_input','reverse_rule'):
            q=_function_flow(x,a,b,missing_input=True,style=style,missing_index=missing_index)
            answer=selected_x
            instruction='Study the flow diagram. Determine the missing input value.'
            claim_context='missing_input'
            rows=['Read the output corresponding to the question mark.',show(rf'y={selected_y}'),'Use the rule shown in the diagram.',show(formula),'Reverse the operations to find the input.',show(rf'x=\frac{{{selected_y}-({b})}}{{{a}}}={answer}')]
            hint='Use the output on the same arrow as the question mark, then reverse the rule.'
        else:
            q=_function_flow(x,a,b,hidden=True,style=style,missing_index=missing_index)
            answer=selected_y
            instruction='Study the flow diagram. Calculate the missing output value.'
            claim_context='missing_output'
            rows=['Identify the input linked to the question mark.',show(rf'x={selected_x}'),'Use the rule shown in the diagram.',show(formula),'Substitute the input and calculate.',show(rf'y={a}({selected_x})+({b})={answer}')]
            hint='Follow the arrows for the input that leads to the question mark.'
        reason='Each input travels through the operation boxes in the order shown by the arrows.'
    final=str(answer)
    if question_type=='true_false':
        true_value=choice([True,False])
        proposed=answer if true_value else answer+choice([-4,-3,-2,2,3,4])
        if claim_context == 'constant_change':
            claim=rf'\text{{A learner states that the output increases by }}{proposed}\text{{ whenever the input increases by 1.}}'
        elif claim_context == 'extended_output':
            claim=rf'\text{{A learner states that the output is }}{proposed}\text{{ when the input is }}{claimed_input}\text{{.}}'
        elif claim_context == 'missing_input':
            claim=rf'\text{{A learner states that the missing input value is }}{proposed}\text{{.}}'
        else:
            claim=rf'\text{{A learner states that the missing output value is }}{proposed}\text{{.}}'
        q=q+rf'\quad {claim}'
        instruction='State if the following statement is True or False:'
        truth=r'\text{True}' if true_value else r'\text{False}'
        private={'answer':truth,'answer_mathjax':mathjax(truth),'solution':sections(q,formula,reason,rows+[show(rf'{answer}'+ ('=' if true_value else r'\ne')+f'{proposed}')],truth),'display_type':'true_false','mcq_options':[{'value':'A','mathjax':mathjax(r'\text{True}'),'label':'True'},{'value':'B','mathjax':mathjax(r'\text{False}'),'label':'False'}],'correct_choice':'A' if true_value else 'B'}
        return q,instruction,'mcq',answer,private,hint
    private={'answer':final,'answer_mathjax':mathjax(final),'solution':sections(q,formula,reason,rows,final)}
    if question_type in ('mcq','dropdown'):
        count=6
        candidates=[answer]
        offsets=list(range(-12,0))+list(range(1,13))
        shuffle(offsets)
        for d in offsets:
            item=answer+d
            if item not in candidates:candidates.append(item)
            if len(candidates)==count:break
        shuffle(candidates)
        letters='ABCDEF'[:count]
        private.update({'display_type':question_type,'mcq_options':[{'value':letter,'mathjax':mathjax(str(v)),'label':str(v)} for letter,v in zip(letters,candidates)],'correct_choice':letters[candidates.index(answer)]})
        instruction+= ' Select the correct answer.' if question_type=='mcq' else ' Select your answer from the dropdown.'
        return q,instruction,'mcq',answer,private,hint
    return q,instruction,'integer',answer,private,hint

def _function_generate(level, skill, question_type=None):
    entries = []
    token = _FUNCTION_DIAGRAM_CONTEXT.set(entries)
    try:
        result = _function_generate_core(level,skill,question_type)
    finally:
        _FUNCTION_DIAGRAM_CONTEXT.reset(token)
    if not entries:
        return result
    q, instruction, kind, value, private, hint = result
    diagrams = []
    for tex, svg in entries:
        if tex in q:
            q = q.replace(tex, r'\,', 1)
            diagrams.append(svg)
    if diagrams:
        q = q.replace(r'\qquad', r'\;').strip()
        if q in (r'\,', '', r'{\,}'):
            q = r'\,'
        q += ''.join('[[PO_DIAGRAM:'+urlsafe_b64encode(svg.encode('utf-8')).decode('ascii').rstrip('=')+']]' for svg in diagrams)
    return q, instruction, kind, value, private, hint
